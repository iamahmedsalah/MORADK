import { HttpException } from '@nestjs/common';
import { z } from 'zod';

import { fail } from './errors.js';

export const voiceProvider = z.enum(['deepgram', 'groq']);
export const voiceMode = z.enum(['egyptian_arabic', 'multilingual']);
type VoiceProvider = z.infer<typeof voiceProvider>;
type VoiceMode = z.infer<typeof voiceMode>;

const deepgramReply = z.object({
  results: z.object({
    channels: z
      .array(
        z.object({
          detected_language: z.string().optional(),
          alternatives: z.array(
            z.object({
              transcript: z.string(),
              confidence: z.number().min(0).max(1).optional(),
              languages: z.array(z.string()).optional(),
            }),
          ),
        }),
      )
      .min(1),
  }),
});
const groqReply = z.object({ text: z.string(), language: z.string().optional() });
const groqModel = 'whisper-large-v3';
const deepgramModel = 'nova-3';

export function voiceProviderKey(provider: VoiceProvider) {
  return (provider === 'deepgram' ? process.env.DEEPGRAM_API_KEY : process.env.GROQ_API_KEY)?.trim() || undefined;
}

export function estimatedVoiceCost(provider: VoiceProvider, audioMs: number) {
  const rate = provider === 'deepgram' ? process.env.DEEPGRAM_STT_USD_PER_HOUR : process.env.GROQ_STT_USD_PER_HOUR;
  if (!rate?.trim() || !Number.isFinite(Number(rate)) || Number(rate) < 0) return null;
  const billedMs = provider === 'groq' ? Math.max(audioMs, 10000) : audioMs;
  return Math.round(((billedMs * Number(rate)) / 3600000) * 1000000) / 1000000;
}

async function sendVoice(url: URL | string, init: RequestInit, signal: AbortSignal) {
  try {
    const response = await fetch(url, {
      ...init,
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429) fail(429, 'VOICE_TRANSCRIPTION_BUSY');
      fail(503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
    }
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof HttpException) throw error;
    fail(503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
  }
}

export async function transcribeDeepgram(
  audio: Uint8Array<ArrayBuffer>,
  key: string,
  mode: VoiceMode,
  keyterms: readonly string[],
  signal: AbortSignal,
) {
  const url = new URL('https://api.deepgram.com/v1/listen');
  url.searchParams.set('model', deepgramModel);
  url.searchParams.set('language', mode === 'multilingual' ? 'multi' : 'ar-EG');
  url.searchParams.set('smart_format', 'true');
  url.searchParams.set('redact_usage', 'true');
  if (mode === 'multilingual') {
    url.searchParams.append('language_hint', 'ar');
    url.searchParams.append('language_hint', 'en');
  }
  for (const term of keyterms) url.searchParams.append('keyterm', term);
  const result = deepgramReply.safeParse(
    await sendVoice(
      url,
      {
        body: audio,
        headers: { Authorization: `Token ${key}`, 'Content-Type': 'audio/wav' },
      },
      signal,
    ),
  );
  if (!result.success) fail(503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
  const channel = result.data.results.channels[0];
  const alternative = channel.alternatives[0];
  return {
    model: deepgramModel,
    transcript: alternative?.transcript ?? '',
    detectedLanguage: alternative?.languages?.[0] ?? channel.detected_language ?? null,
    confidence: alternative?.confidence ?? null,
  };
}

export async function transcribeGroq(audio: Uint8Array<ArrayBuffer>, key: string, signal: AbortSignal) {
  const form = new FormData();
  form.append('file', new Blob([audio], { type: 'audio/wav' }), 'clip.wav');
  form.append('model', groqModel);
  form.append('language', 'ar');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  form.append(
    'prompt',
    'طلبات من بقالة مصرية. كرتونة، شنطة، عبوة، كيس، زجاجة إزاز، لتر، كيلو. أسماء ماركات بالعربي والإنجليزي.',
  );
  const result = groqReply.safeParse(
    await sendVoice(
      'https://api.groq.com/openai/v1/audio/transcriptions',
      {
        body: form,
        headers: { Authorization: `Bearer ${key}` },
      },
      signal,
    ),
  );
  if (!result.success) fail(503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
  return {
    model: groqModel,
    transcript: result.data.text,
    detectedLanguage: result.data.language ?? null,
    confidence: null,
  };
}
