import {
  expectData,
  type VoiceSearchLine,
  type VoiceTranscriptionMode,
  type VoiceTranscriptionProvider,
} from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from './app-header';
import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { MotionCard, MotionPulse } from './motion';
import { Heading } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, InfoBadge, Loading, Problem, TextAction } from './ui';
import { VoiceLab } from './voice-lab';
import { useVoiceRecording } from './voice-recording';
import { selectVoiceTarget } from './voice-target';
import { voiceSeconds } from './voice-wave';

export type VoiceSuggestion = Pick<VoiceSearchLine, 'quantity' | 'unit'>;

const waveHeights = [14, 24, 38, 20, 46, 32, 16, 42, 26, 44, 22, 34, 14];

export function VoiceReview({
  onBack,
  cartCount,
  onCart,
  renderOffers,
}: {
  onBack: () => void;
  cartCount?: number;
  onCart?: () => void;
  renderOffers: (id: string, suggestion: VoiceSuggestion) => ReactNode;
}) {
  const { t, number, unit } = useLocale();
  const { styles, colors } = useTheme();
  const [transcript, setTranscript] = useState('');
  const [transcriptionReady, setTranscriptionReady] = useState(false);
  const [lines, setLines] = useState<VoiceSearchLine[]>();
  const [choice, setChoice] = useState<{ line: number; id: string }>();
  const [problem, setProblem] = useState<unknown>();
  const [searching, setSearching] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [lab, setLab] = useState(false);
  const [clip, setClip] = useState<ArrayBuffer>();
  const discardClip = useCallback(() => setClip(undefined), []);
  const [mode, setMode] = useState<VoiceTranscriptionMode>('egyptian_arabic');
  const [selectedProvider, setSelectedProvider] = useState<VoiceTranscriptionProvider>();
  const recording = useVoiceRecording(acceptTranscript, setClip);
  const recordingBusy = recording.phase !== 'idle';
  const {
    data: providers,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['voice-transcription-providers'],
    queryFn: async ({ signal }) => expectData(await session.api.GET('/catalog/voice-transcription', { signal })),
    retry: false,
  });
  const target = selectVoiceTarget(providers, selectedProvider, mode);

  useEffect(() => () => request.current?.abort(), []);

  function edit(value: string) {
    setTranscriptionReady(false);
    setTranscript(value);
    setLines(undefined);
    setChoice(undefined);
    setProblem(undefined);
  }

  function acceptTranscript(value: string) {
    edit(value);
    setTranscriptionReady(true);
  }

  function closeLab() {
    discardClip();
    setLab(false);
  }

  async function match() {
    if (request.current || recordingBusy || !transcript.trim()) return;
    const current = new AbortController();
    request.current = current;
    setSearching(true);
    setProblem(undefined);
    setLines(undefined);
    setChoice(undefined);
    try {
      const result = expectData(
        await session.api.POST('/catalog/voice-search', {
          signal: current.signal,
          body: { transcript: transcript.trim() },
        }),
      );
      if (!current.signal.aborted) setLines(result.lines);
    } catch (error) {
      if (!current.signal.aborted) setProblem(error);
    } finally {
      request.current = null;
      if (!current.signal.aborted) setSearching(false);
    }
  }

  const activeProviderLabel = target
    ? `${target.provider === 'deepgram' ? 'Deepgram' : 'Groq'} · ${t(mode === 'egyptian_arabic' ? 'voiceEgyptianMode' : 'voiceMixedMode')}`
    : undefined;

  return (
    <>
      <AppHeader
        mode="subpage"
        title={t(lab ? 'voiceLab' : 'voiceSearch')}
        onBack={onBack}
        cartCount={cartCount}
        onCartPress={onCart}
      />

      {activeProviderLabel && !lab && (
        <View style={styles.spread}>
          <InfoBadge icon="mic" tone="info" label={activeProviderLabel} />
          <Copy muted>{t('voiceCaptureHelp', { seconds: number(voiceSeconds) })}</Copy>
        </View>
      )}

      <MotionCard>
        <View style={[styles.card, layout.heroCard]}>
          <View style={layout.waveform}>
            {waveHeights.map((height, index) => (
              <View
                key={index}
                style={[
                  layout.waveBar,
                  {
                    height,
                    backgroundColor:
                      recording.phase === 'recording'
                        ? height > 30
                          ? colors.primary
                          : colors.blueLayer
                        : colors.selected,
                  },
                ]}
              />
            ))}
          </View>

          <MotionPulse active={recording.phase === 'recording'}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                recording.phase === 'recording'
                  ? t(lab ? 'voiceLabStop' : 'voiceStop')
                  : t(target?.provider === 'groq' ? 'voiceRecordGroq' : 'voiceRecord')
              }
              disabled={
                searching || recording.phase === 'starting' || recording.phase === 'uploading' || (!lab && !target)
              }
              onPress={() => {
                if (recording.phase === 'recording') {
                  void recording.finish();
                } else if (lab) {
                  setClip(undefined);
                  void recording.start();
                } else if (target) {
                  void recording.start(target);
                }
              }}
              style={[layout.micOuter, { backgroundColor: colors.selected }]}
            >
              <View
                style={[
                  layout.micInner,
                  { backgroundColor: recording.phase === 'recording' ? colors.error : colors.primary },
                ]}
              >
                <AppIcon name={recording.phase === 'recording' ? 'check' : 'mic'} color={colors.onPrimary} size={30} />
              </View>
            </Pressable>
          </MotionPulse>

          <View style={layout.heroCopy}>
            <Text
              style={[
                styles.sectionHeading,
                styles.centerText,
                { color: recording.phase === 'recording' ? colors.primary : colors.ink },
              ]}
            >
              {t(recording.phase === 'recording' ? 'voiceListening' : 'voiceCaptureTitle')}
            </Text>
            <Text style={[styles.text, styles.muted, styles.centerText, { fontSize: 14 }]}>
              {recording.phase === 'recording'
                ? t('voiceStepHint')
                : t('voiceCaptureHelp', { seconds: number(voiceSeconds) })}
            </Text>
          </View>

          {recording.phase === 'recording' ? (
            <View style={{ width: '100%', gap: 10 }}>
              <RecordingProgress deadline={recording.deadline} />
              <Button icon="check" label={t(lab ? 'voiceLabStop' : 'voiceStop')} onPress={recording.finish} />
            </View>
          ) : recordingBusy ? (
            <Loading label={t(recording.phase === 'uploading' ? 'voiceTranscribing' : 'voiceStarting')} />
          ) : lab ? (
            <View style={{ width: '100%', gap: 10 }}>
              <Copy muted>{t('voiceLabHelp')}</Copy>
              <Button
                icon="mic"
                label={t('voiceRecord')}
                disabled={searching}
                onPress={() => {
                  setClip(undefined);
                  void recording.start();
                }}
              />
              {clip && (
                <VoiceLab
                  audio={clip}
                  providers={providers}
                  onDiscard={discardClip}
                  onUseTranscript={(value) => {
                    acceptTranscript(value);
                    closeLab();
                  }}
                />
              )}
            </View>
          ) : (
            <View style={{ width: '100%', gap: 10 }}>
              {isPending && <Loading label={t('voiceLoadingProviders')} />}
              {providers?.deepgramEnabled && providers.groqEnabled && (
                <View style={styles.row}>
                  <Button
                    label="Deepgram"
                    ltr
                    light
                    selected={target?.provider === 'deepgram'}
                    onPress={() => setSelectedProvider('deepgram')}
                  />
                  <Button
                    label="Groq"
                    ltr
                    light
                    selected={target?.provider === 'groq'}
                    onPress={() => setSelectedProvider('groq')}
                  />
                </View>
              )}
              {target?.provider === 'deepgram' && (
                <View style={styles.row}>
                  <Button
                    label={t('voiceEgyptianMode')}
                    light
                    selected={mode === 'egyptian_arabic'}
                    onPress={() => setMode('egyptian_arabic')}
                  />
                  <Button
                    label={t('voiceMixedMode')}
                    light
                    selected={mode === 'multilingual'}
                    onPress={() => setMode('multilingual')}
                  />
                </View>
              )}
              {target && (
                <Button
                  icon="mic"
                  label={t(target.provider === 'deepgram' ? 'voiceRecordDeepgram' : 'voiceRecordGroq')}
                  disabled={searching}
                  onPress={() => void recording.start(target)}
                />
              )}
              {isError && <Button light label={t('voiceProviderRetry')} onPress={() => void refetch()} />}
              {!isPending && !target && <Copy muted>{t('voiceTypedOnly')}</Copy>}
            </View>
          )}
          {(recording.phase === 'recording' || recording.phase === 'uploading') && (
            <View style={{ width: '100%' }}>
              <Button icon="cancel" light label={t('voiceCancel')} onPress={() => recording.cancel()} />
            </View>
          )}
          {recording.error !== undefined && <Problem error={recording.error} />}
        </View>
      </MotionCard>

      {lab ? (
        !recordingBusy && <TextAction icon="back" label={t('voiceLabClose')} onPress={closeLab} />
      ) : (
        <>
          <View style={styles.card}>
            <Heading section title={t('voiceReviewTitle')} />
            {transcriptionReady && !recordingBusy && (
              <View accessibilityLiveRegion="polite">
                <InfoBadge icon="check" tone="good" label={t('voiceTranscriptReady')} />
              </View>
            )}
            <Field
              label={t('voiceTranscript')}
              placeholder={t('voiceExample')}
              multiline
              maxLength={400}
              editable={!searching && !recordingBusy}
              value={transcript}
              onChangeText={edit}
              style={{ minHeight: 88, textAlignVertical: 'top' }}
            />
            <Copy muted>{t('voiceLineHelp')}</Copy>
            {problem !== undefined && <Problem error={problem} />}
            <Button
              icon="search"
              label={t('voiceMatch')}
              busy={searching}
              disabled={recordingBusy || !transcript.trim()}
              onPress={match}
            />
          </View>

          {!recordingBusy && lines && (
            <>
              <View style={[styles.alertBanner, { backgroundColor: colors.selected }]}>
                <Text style={[styles.strong, { fontSize: 13, color: colors.primary }]}>{t('voiceGuardrail')}</Text>
              </View>
              <Heading section title={t('voiceReviewMatches')} />
            </>
          )}

          {!recordingBusy &&
            lines?.map((line, index) => (
              <View key={index} style={styles.card}>
                <View style={styles.spread}>
                  <Copy strong>{isolate(line.source)}</Copy>
                  {line.status === 'matched' && line.matchType !== 'approximate' ? (
                    <InfoBadge icon="check" tone="good" label={t('voiceMatchExact')} />
                  ) : line.matchType === 'approximate' ? (
                    <InfoBadge icon="warning" tone="warning" label={t('voiceApproximate')} />
                  ) : null}
                </View>

                <View style={styles.row}>
                  {line.quantity === null ? (
                    <InfoBadge tone="warning" icon="warning" label={t('reviewVoiceCount')} />
                  ) : (
                    <InfoBadge
                      icon="pack"
                      tone="info"
                      label={t('voiceSuggestedQuantity', {
                        quantity: number(line.quantity),
                        unit: line.unit ? unit(line.unit, line.quantity) : t('voiceUnitUnspecified'),
                      })}
                    />
                  )}
                </View>

                {line.packaging && <Copy muted>{t(line.packaging === 'glass' ? 'voiceGlass' : 'voicePlastic')}</Copy>}
                {line.size && <Copy muted>{t('voiceRequestedSize', { size: isolate(line.size) })}</Copy>}
                {line.matchType !== 'approximate' && line.status !== 'matched' && (
                  <Copy muted>{t(line.status === 'ambiguous' ? 'voiceAmbiguous' : 'voiceNoMatch')}</Copy>
                )}

                {line.candidates.map((candidate) => (
                  <Button
                    key={candidate.id}
                    icon="catalog"
                    light
                    label={`${isolate(candidate.name)} · ${isolate(candidate.brand)} · ${isolate(candidate.category)}`}
                    selected={choice?.line === index && choice.id === candidate.id}
                    onPress={() => setChoice({ line: index, id: candidate.id })}
                  />
                ))}

                {choice?.line === index && (
                  <>
                    <View style={styles.rule} />
                    <Copy strong>{t('voiceConfirmOffer')}</Copy>
                    {renderOffers(choice.id, line)}
                  </>
                )}
              </View>
            ))}

          {__DEV__ && !recordingBusy && !searching && (
            <TextAction
              icon="mic"
              label={t('voiceLab')}
              onPress={() => {
                discardClip();
                setLab(true);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function RecordingProgress({ deadline }: { deadline: number }) {
  const { t, number } = useLocale();
  const { colors, styles } = useTheme();
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  useEffect(() => {
    const interval = setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 200);
    return () => clearInterval(interval);
  }, [deadline]);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('voiceTimeLeft', { seconds: number(remaining) })}
      accessibilityValue={{ min: 0, max: voiceSeconds, now: remaining }}
      style={layout.progress}
    >
      <Text style={[styles.strong, styles.centerText, { color: colors.primary }]}>
        {t('voiceTimeLeft', { seconds: number(remaining) })}
      </Text>
      <View style={[layout.track, { backgroundColor: colors.selected }]}>
        <View style={{ width: `${(remaining / voiceSeconds) * 100}%`, backgroundColor: colors.primary, height: 6 }} />
      </View>
    </View>
  );
}

const layout = StyleSheet.create({
  heroCard: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 14,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
  },
  waveBar: {
    width: 7,
    borderRadius: 4,
  },
  micOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopy: {
    alignItems: 'center',
    gap: 4,
  },
  progress: { gap: 6 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
