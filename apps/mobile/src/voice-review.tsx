import {
  expectData,
  type VoiceSearchLine,
  type VoiceTranscriptionMode,
  type VoiceTranscriptionProvider,
} from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, ScreenHeader } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge, Field, Loading, Problem, TextAction } from './ui';
import { VoiceLab } from './voice-lab';
import { useVoiceRecording } from './voice-recording';
import { selectVoiceTarget } from './voice-target';
import { voiceSeconds } from './voice-wave';

export type VoiceSuggestion = Pick<VoiceSearchLine, 'quantity' | 'unit'>;

export function VoiceReview({
  onBack,
  renderOffers,
}: {
  onBack: () => void;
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

  return (
    <>
      <ScreenHeader title={t(lab ? 'voiceLab' : 'voiceSearch')} onBack={onBack} />
      <View style={styles.card}>
        <View style={[styles.row, layout.captureHeader]}>
          <View style={[layout.mic, { backgroundColor: colors.selected }]}>
            <AppIcon name="mic" color={colors.primary} size={28} />
          </View>
          <View style={layout.captureCopy}>
            <Copy strong>{t(recording.phase === 'recording' ? 'voiceListening' : 'voiceCaptureTitle')}</Copy>
            <Copy muted>{t('voiceCaptureHelp', { seconds: number(voiceSeconds) })}</Copy>
          </View>
        </View>
        {recording.phase === 'recording' ? (
          <>
            <RecordingProgress deadline={recording.deadline} />
            <Button icon="check" label={t(lab ? 'voiceLabStop' : 'voiceStop')} onPress={recording.finish} />
          </>
        ) : recordingBusy ? (
          <Loading label={t(recording.phase === 'uploading' ? 'voiceTranscribing' : 'voiceStarting')} />
        ) : lab ? (
          <>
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
          </>
        ) : (
          <>
            {isPending && <Loading label={t('voiceLoadingProviders')} />}
            {providers?.deepgramEnabled && providers.groqEnabled && (
              <>
                <Copy strong>{t('voiceProvider')}</Copy>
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
              </>
            )}
            {target?.provider === 'deepgram' && (
              <>
                <Copy strong>{t('voiceRecordingMode')}</Copy>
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
              </>
            )}
            {target && (
              <>
                <Copy muted>{t('voiceCloudHelp')}</Copy>
                <Button
                  icon="mic"
                  label={t(target.provider === 'deepgram' ? 'voiceRecordDeepgram' : 'voiceRecordGroq')}
                  disabled={searching}
                  onPress={() => void recording.start(target)}
                />
              </>
            )}
            {isError && <Button light label={t('voiceProviderRetry')} onPress={() => void refetch()} />}
            {!isPending && !target && <Copy muted>{t('voiceTypedOnly')}</Copy>}
          </>
        )}
        {(recording.phase === 'recording' || recording.phase === 'uploading') && (
          <Button icon="cancel" light label={t('voiceCancel')} onPress={() => recording.cancel()} />
        )}
        {recording.error !== undefined && <Problem error={recording.error} />}
      </View>
      {lab ? (
        !recordingBusy && <TextAction icon="back" label={t('voiceLabClose')} onPress={closeLab} />
      ) : (
        <>
          <View style={styles.card}>
            <Heading section title={t('voiceReviewTitle')} />
            {transcriptionReady && !recordingBusy && (
              <View accessibilityLiveRegion="polite">
                <Copy muted>{t('voiceTranscriptReady')}</Copy>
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
              style={{ minHeight: 96, textAlignVertical: 'top' }}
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
          {!recordingBusy && lines && <Heading section title={t('voiceReviewMatches')} />}
          {!recordingBusy &&
            lines?.map((line, index) => (
              <View key={index} style={styles.card}>
                <Copy strong>{isolate(line.source)}</Copy>
                {line.quantity === null ? (
                  <InfoBadge warning icon="warning" label={t('reviewVoiceCount')} />
                ) : (
                  <View style={styles.row}>
                    <InfoBadge
                      icon="pack"
                      label={t('voiceSuggestedQuantity', {
                        quantity: number(line.quantity),
                        unit: line.unit ? unit(line.unit, line.quantity) : t('voiceUnitUnspecified'),
                      })}
                    />
                  </View>
                )}
                {line.packaging && <Copy muted>{t(line.packaging === 'glass' ? 'voiceGlass' : 'voicePlastic')}</Copy>}
                {line.size && <Copy muted>{t('voiceRequestedSize', { size: isolate(line.size) })}</Copy>}
                {line.matchType === 'approximate' ? (
                  <InfoBadge warning icon="warning" label={t('voiceApproximate')} />
                ) : (
                  line.status !== 'matched' && (
                    <Copy muted>{t(line.status === 'ambiguous' ? 'voiceAmbiguous' : 'voiceNoMatch')}</Copy>
                  )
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
                    <Copy strong>{t('voiceConfirmOffer')}</Copy>
                    {renderOffers(choice.id, line)}
                  </>
                )}
              </View>
            ))}
          {__DEV__ && !recordingBusy && !searching && <TextAction label={t('voiceLab')} onPress={() => setLab(true)} />}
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
      <Text style={[styles.text, styles.muted]}>{t('voiceTimeLeft', { seconds: number(remaining) })}</Text>
      <View style={[layout.track, { backgroundColor: colors.selected }]}>
        <View style={{ width: `${(remaining / voiceSeconds) * 100}%`, backgroundColor: colors.primary, height: 6 }} />
      </View>
    </View>
  );
}

const layout = StyleSheet.create({
  captureHeader: { flexWrap: 'nowrap', gap: 12 },
  captureCopy: { flex: 1, minWidth: 0 },
  mic: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  progress: { gap: 4 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
