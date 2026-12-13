import {
  ApiError,
  type VoiceTranscriptionMode,
  type VoiceTranscriptionProvider,
  type VoiceTranscriptionResult,
} from '@moradk/api-client';
import { useAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { AppState, View, useWindowDimensions } from 'react-native';

import { useLocale } from './locale';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Problem } from './ui';

const labProviders = ['deepgram', 'groq'] as const;
type Outcome = { result: VoiceTranscriptionResult; text: string } | { error: unknown };

export function VoiceLab({
  audio,
  providers,
  onDiscard,
  onUseTranscript,
}: {
  audio: ArrayBuffer;
  providers?: { deepgramEnabled: boolean; groqEnabled: boolean };
  onDiscard: () => void;
  onUseTranscript: (value: string) => void;
}) {
  const { t, number } = useLocale();
  const { styles } = useTheme();
  const { width } = useWindowDimensions();
  const player = useAudioPlayer();
  const playback = useRef<File | undefined>(undefined);
  const active = useRef<AbortController | undefined>(undefined);
  const [mode, setMode] = useState<VoiceTranscriptionMode>('egyptian_arabic');
  const [busy, setBusy] = useState(false);
  const [playbackError, setPlaybackError] = useState<unknown>();
  const [results, setResults] = useState<Partial<Record<VoiceTranscriptionProvider, Outcome>>>({});
  const enabled = { deepgram: Boolean(providers?.deepgramEnabled), groq: Boolean(providers?.groqEnabled) };

  useEffect(() => {
    const interruption = AppState.addEventListener('change', (state) => {
      if (state === 'background') onDiscard();
    });
    const file = new File(Paths.cache, 'moradk-voice-lab.wav');
    try {
      if (file.exists) file.delete();
    } catch {
      // Playback will report any filesystem failure when requested.
    }
    return () => {
      interruption.remove();
      active.current?.abort();
      try {
        if (playback.current?.exists) playback.current.delete();
      } catch {
        // The next lab session clears the same cache path before use.
      }
    };
  }, [audio, onDiscard]);

  async function play() {
    let newFile: File | undefined;
    try {
      setPlaybackError(undefined);
      if (!playback.current) {
        const file = new File(Paths.cache, 'moradk-voice-lab.wav');
        newFile = file;
        file.create({ overwrite: true });
        file.writeSync(new Uint8Array(audio));
        player.replace(file.uri);
        playback.current = file;
      } else {
        await player.seekTo(0);
      }
      player.play();
    } catch {
      try {
        if (newFile?.exists) newFile.delete();
      } catch {
        // The next lab session clears the same path.
      }
      setPlaybackError(new ApiError('VOICE_RECORDING_UNAVAILABLE'));
    }
  }

  async function compare(selection: readonly VoiceTranscriptionProvider[]) {
    if (active.current || selection.some((provider) => !enabled[provider])) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const pending = new Set(selection);
    const deadline = setTimeout(() => {
      if (controller.signal.aborted) return;
      controller.abort();
      const timeouts = [...pending].map((provider) => [
        provider,
        { error: new ApiError('VOICE_TRANSCRIPTION_UNAVAILABLE') },
      ]);
      setResults((old) => ({
        ...old,
        ...Object.fromEntries(timeouts),
      }));
      setBusy(false);
    }, 55000);
    try {
      await Promise.all(
        selection.map(async (provider) => {
          try {
            const result = await session.transcribeVoice(audio, controller.signal, {
              provider,
              mode: provider === 'deepgram' ? mode : 'egyptian_arabic',
            });
            if (!controller.signal.aborted)
              setResults((old) => ({ ...old, [provider]: { result, text: result.transcript } }));
          } catch (error) {
            if (!controller.signal.aborted) setResults((old) => ({ ...old, [provider]: { error } }));
          } finally {
            pending.delete(provider);
          }
        }),
      );
    } finally {
      clearTimeout(deadline);
      active.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <Button light label={t('voiceLabPlay')} onPress={play} />
      <Button light label={t('voiceLabDiscard')} onPress={onDiscard} />
      {playbackError !== undefined && <Problem error={playbackError} />}
      <Copy muted>{t('voiceCloudHelp')}</Copy>
      {enabled.deepgram && (
        <View style={styles.row}>
          <Button
            light
            label={t('voiceEgyptianMode')}
            selected={mode === 'egyptian_arabic'}
            disabled={busy}
            onPress={() => setMode('egyptian_arabic')}
          />
          <Button
            light
            label={t('voiceMixedMode')}
            selected={mode === 'multilingual'}
            disabled={busy}
            onPress={() => setMode('multilingual')}
          />
        </View>
      )}
      <Button
        label={t('voiceLabCompare')}
        busy={busy}
        disabled={!enabled.deepgram || !enabled.groq}
        onPress={() => compare(labProviders)}
      />
      <View style={width >= 720 ? styles.row : { gap: 12 }}>
        {labProviders.map((provider) => {
          const outcome = results[provider];
          return (
            <View key={provider} style={[styles.card, width >= 720 && { flex: 1, minWidth: 0 }]}>
              <Button
                light
                label={t(provider === 'deepgram' ? 'voiceLabDeepgram' : 'voiceLabGroq')}
                disabled={busy || !enabled[provider]}
                onPress={() => compare([provider])}
              />
              {!enabled[provider] && <Copy muted>{t('voiceProviderOff')}</Copy>}
              {outcome &&
                ('error' in outcome ? (
                  <Problem error={outcome.error} />
                ) : (
                  <>
                    <Field
                      label={t('voiceTranscript')}
                      value={outcome.text}
                      multiline
                      maxLength={400}
                      onChangeText={(text) =>
                        setResults((old) => ({ ...old, [provider]: { result: outcome.result, text } }))
                      }
                    />
                    <Copy muted>
                      {t('voiceLabTiming', {
                        processing: number(outcome.result.processingMs),
                        audio: number(outcome.result.audioMs),
                      })}
                    </Copy>
                    {outcome.result.estimatedCostUsd !== null && (
                      <Copy muted>{t('voiceLabCost', { cost: outcome.result.estimatedCostUsd.toFixed(6) })}</Copy>
                    )}
                    <Button
                      light
                      icon="search"
                      label={t('voiceLabUseTranscript')}
                      disabled={busy || !outcome.text.trim()}
                      onPress={() => onUseTranscript(outcome.text)}
                    />
                  </>
                ))}
            </View>
          );
        })}
      </View>
    </>
  );
}
