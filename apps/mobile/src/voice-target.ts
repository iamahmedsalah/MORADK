import type { VoiceTranscriptionMode, VoiceTranscriptionProvider } from '@moradk/api-client';

export function selectVoiceTarget(
  providers: { deepgramEnabled: boolean; groqEnabled: boolean } | undefined,
  selected: VoiceTranscriptionProvider | undefined,
  deepgramMode: VoiceTranscriptionMode,
): { provider: VoiceTranscriptionProvider; mode: VoiceTranscriptionMode } | undefined {
  if (providers?.groqEnabled && selected === 'groq') return { provider: 'groq', mode: 'egyptian_arabic' };
  if (providers?.deepgramEnabled) return { provider: 'deepgram', mode: deepgramMode };
  if (providers?.groqEnabled) return { provider: 'groq', mode: 'egyptian_arabic' };
}
