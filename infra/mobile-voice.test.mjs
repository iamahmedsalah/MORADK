import assert from 'node:assert/strict';
import test from 'node:test';

import { selectVoiceTarget } from '../apps/mobile/src/voice-target.ts';
import { voicePcmLimit, voiceWave } from '../apps/mobile/src/voice-wave.ts';

test('mobile voice produces the canonical mono 16 kHz PCM WAV accepted by the API', () => {
  const pcm = Uint8Array.of(1, 2, 3, 4);
  const wave = Buffer.from(voiceWave(pcm));
  assert.equal(wave.length, 48);
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wave.readUInt32LE(4), wave.length - 8);
  assert.equal(wave.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wave.readUInt32LE(16), 16);
  assert.equal(wave.readUInt16LE(20), 1);
  assert.equal(wave.readUInt16LE(22), 1);
  assert.equal(wave.readUInt32LE(24), 16000);
  assert.equal(wave.readUInt32LE(28), 32000);
  assert.equal(wave.readUInt16LE(32), 2);
  assert.equal(wave.readUInt16LE(34), 16);
  assert.equal(wave.toString('ascii', 36, 40), 'data');
  assert.equal(wave.readUInt32LE(40), pcm.length);
  assert.deepEqual([...wave.subarray(44)], [...pcm]);
});

test('mobile voice accepts 15 seconds and rejects oversized, empty or incomplete PCM', () => {
  assert.equal(voiceWave(new Uint8Array(voicePcmLimit)).byteLength, 480044);
  for (const size of [0, 1, voicePcmLimit + 2]) {
    assert.throws(() => voiceWave(new Uint8Array(size)), RangeError);
  }
});

test('mobile prefers Deepgram, preserves its language mode and keeps Groq selectable', () => {
  const both = { deepgramEnabled: true, groqEnabled: true };
  assert.deepEqual(selectVoiceTarget(both, undefined, 'egyptian_arabic'), {
    provider: 'deepgram',
    mode: 'egyptian_arabic',
  });
  assert.deepEqual(selectVoiceTarget(both, 'deepgram', 'multilingual'), { provider: 'deepgram', mode: 'multilingual' });
  assert.deepEqual(selectVoiceTarget(both, 'groq', 'multilingual'), { provider: 'groq', mode: 'egyptian_arabic' });
  assert.deepEqual(selectVoiceTarget({ ...both, deepgramEnabled: false }, 'deepgram', 'multilingual'), {
    provider: 'groq',
    mode: 'egyptian_arabic',
  });
  assert.equal(selectVoiceTarget(undefined, undefined, 'egyptian_arabic'), undefined);
  assert.equal(selectVoiceTarget({ deepgramEnabled: false, groqEnabled: false }, 'groq', 'egyptian_arabic'), undefined);
});
