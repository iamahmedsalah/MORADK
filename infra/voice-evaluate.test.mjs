import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { evaluateVoice, scoreVoiceClip } from './voice-evaluate.mjs';

const productId = '40000000-0000-4000-8000-000000000001';
const clip = {
  speaker: 'speaker-a',
  split: 'test',
  file: 'sample.wav',
  transcript: '٣ كَرْتُونة أَرُز',
  items: [{ productId, quantity: 3, unit: 'carton' }],
};

test('voice evaluation measures correct products, packs and hallucinated lines independently', () => {
  const report = {
    referenceWords: 0,
    wordErrors: 0,
    clipsWithWordErrors: 0,
    referenceItems: 0,
    extraLines: 0,
    productHitsAt5: 0,
    exactQuantities: 0,
    exactFirstItems: 0,
  };
  const line = { quantity: 2, unit: 'carton', candidates: [{ id: productId }] };
  scoreVoiceClip(clip, '3 كرتونة ارز', [line, line], report);
  assert.deepEqual(report, {
    referenceWords: 3,
    wordErrors: 0,
    clipsWithWordErrors: 0,
    referenceItems: 1,
    extraLines: 1,
    productHitsAt5: 1,
    exactQuantities: 0,
    exactFirstItems: 0,
  });
});

test('voice evaluation rejects split leakage and cloud execution without opt-in before any network call', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'moradk-voice-manifest-'));
  try {
    const file = join(directory, 'test.json');
    await writeFile(file, JSON.stringify({ profiles: [{ id: 'deepgram-eg', engine: 'deepgram' }], clips: [clip] }));
    await assert.rejects(evaluateVoice(file, [], {}), /requires --allow-cloud/);
    await assert.rejects(evaluateVoice(file, ['--allow-cloud'], {}), /no eligible evaluation clips/);
    await writeFile(
      file,
      JSON.stringify({
        profiles: [{ id: 'groq-ar', engine: 'groq' }],
        clips: [clip, { ...clip, split: 'dev' }],
      }),
    );
    await assert.rejects(evaluateVoice(file, [], {}), /speaker shared across splits/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
