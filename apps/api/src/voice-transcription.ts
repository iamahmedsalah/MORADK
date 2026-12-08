import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';

import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { limitAuth, type Actor } from './identity.js';
import {
  estimatedVoiceCost,
  transcribeDeepgram,
  transcribeGroq,
  voiceProviderKey,
  type voiceMode,
  type voiceProvider,
} from './voice-providers.js';

export const voiceAudioType = 'audio/wav';
export const voiceTranscript = z.string().trim().min(1).max(400);
const maxAudioBytes = 44 + 15 * 16000 * 2;

function isPcmWave(file: Buffer) {
  return (
    file.length > 44 &&
    file.length % 2 === 0 &&
    file.toString('ascii', 0, 4) === 'RIFF' &&
    file.readUInt32LE(4) === file.length - 8 &&
    file.toString('ascii', 8, 16) === 'WAVEfmt ' &&
    file.readUInt32LE(16) === 16 &&
    file.readUInt16LE(20) === 1 &&
    file.readUInt16LE(22) === 1 &&
    file.readUInt32LE(24) === 16000 &&
    file.readUInt32LE(28) === 32000 &&
    file.readUInt16LE(32) === 2 &&
    file.readUInt16LE(34) === 16 &&
    file.toString('ascii', 36, 40) === 'data' &&
    file.readUInt32LE(40) === file.length - 44
  );
}

async function readAudio(request: Request) {
  if (!request.is(voiceAudioType) || (request.headers['content-encoding'] ?? 'identity') !== 'identity') {
    fail(415, 'VOICE_AUDIO_TYPE_UNSUPPORTED');
  }
  if (Number(request.headers['content-length']) > maxAudioBytes) fail(413, 'VOICE_AUDIO_TOO_LARGE');
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxAudioBytes) {
      request.res?.setHeader('Connection', 'close');
      fail(413, 'VOICE_AUDIO_TOO_LARGE');
    }
    chunks.push(chunk);
  }
  const audio = Buffer.concat(chunks, size);
  if (!isPcmWave(audio)) fail(422, 'VOICE_AUDIO_INVALID');
  return audio;
}

const retailVocabulary = ['أرز', 'زيت', 'كرتونة', 'عبوة', 'لتر', 'كيلو', 'إزاز', 'باكت'];
const retailBrands = ['كريستال', 'جهينة', 'بيبسي', 'كوكاكولا', 'Crystal', 'Juhayna', 'Pepsi', 'Coca-Cola'];

@Injectable()
export class VoiceTranscription {
  private readonly active = new Set<string>();

  constructor(private readonly db: Db) {}

  capabilities() {
    return { deepgramEnabled: Boolean(voiceProviderKey('deepgram')), groqEnabled: Boolean(voiceProviderKey('groq')) };
  }

  async transcribe(
    request: Request,
    actor: Actor,
    provider: z.infer<typeof voiceProvider>,
    mode: z.infer<typeof voiceMode>,
  ) {
    if (provider === 'groq' && mode !== 'egyptian_arabic') fail(400, 'VALIDATION_FAILED');
    const key = voiceProviderKey(provider);
    if (!key) fail(503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
    const audio = new Uint8Array(await readAudio(request));
    const audioMs = Math.round((audio.length - 44) / 32);
    const actorKey = `voice:${provider}:${sha256(actor.userId + ':' + actor.organizationId)}`;
    if (this.active.has(actorKey) || this.active.size >= 8) fail(429, 'VOICE_TRANSCRIPTION_BUSY');
    this.active.add(actorKey);
    const controller = new AbortController();
    const close = () => controller.abort();
    request.res?.once('close', close);
    if (request.res?.destroyed) close();
    try {
      await limitAuth(
        this.db,
        [
          { key: actorKey, limit: 30 },
          { key: `voice-org:${provider}:${sha256(actor.organizationId)}`, limit: 80 },
        ],
        'VOICE_TRANSCRIPTION_BUSY',
      );
      const keyterms = provider === 'deepgram' ? await this.catalogKeyterms() : [];
      const started = performance.now();
      const result =
        provider === 'deepgram'
          ? await transcribeDeepgram(audio, key, mode, keyterms, controller.signal)
          : await transcribeGroq(audio, key, controller.signal);
      if (!result.transcript.trim()) fail(422, 'VOICE_TRANSCRIPT_EMPTY');
      const transcript = voiceTranscript.safeParse(result.transcript);
      if (!transcript.success) fail(422, 'VOICE_TRANSCRIPT_TOO_LONG');
      return {
        ...result,
        provider,
        transcript: transcript.data,
        processingMs: Math.round(performance.now() - started),
        audioMs,
        estimatedCostUsd: estimatedVoiceCost(provider, audioMs),
      };
    } finally {
      request.res?.removeListener('close', close);
      this.active.delete(actorKey);
    }
  }

  private async catalogKeyterms() {
    const { rows } = await this.db.query<{ term: string }>(
      `SELECT b.name AS term FROM brands b
       WHERE b.name = ANY($1::text[]) AND EXISTS (
         SELECT 1 FROM canonical_products p WHERE p.brand_id = b.id AND p.active
       )
       UNION
       SELECT a.alias AS term FROM product_aliases a JOIN canonical_products p ON p.id = a.product_id AND p.active
       WHERE a.alias = ANY($1::text[])
       ORDER BY term LIMIT 8`,
      [retailBrands],
    );
    return [...retailVocabulary, ...rows.map(({ term }) => term)];
  }
}
