import { ApiError, type VoiceTranscriptionMode, type VoiceTranscriptionProvider } from '@moradk/api-client';
import { requestRecordingPermissionsAsync, useAudioStream } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { session } from './session';
import { voicePcmLimit, voiceSampleRate, voiceSeconds, voiceWave } from './voice-wave';

type Recording = {
  controller: AbortController;
  target?: { provider: VoiceTranscriptionProvider; mode: VoiceTranscriptionMode };
  pcm?: Uint8Array;
  bytes: number;
  phase: 'starting' | 'recording' | 'uploading';
  timer?: ReturnType<typeof setTimeout>;
};

type CaptureState = { phase: 'idle' | 'starting' | 'uploading' } | { phase: 'recording'; deadline: number };

export function useVoiceRecording(onTranscript: (value: string) => void, onClip: (audio: ArrayBuffer) => void) {
  const current = useRef<Recording | null>(null);
  const [capture, setCapture] = useState<CaptureState>({ phase: 'idle' });
  const [error, setError] = useState<unknown>();
  const { stream } = useAudioStream({
    sampleRate: voiceSampleRate,
    channels: 1,
    encoding: 'int16',
    onBuffer({ data }) {
      const recording = current.current;
      if (!recording?.pcm) return;
      const size = Math.min(data.byteLength, voicePcmLimit - recording.bytes);
      recording.pcm.set(new Uint8Array(data, 0, size), recording.bytes);
      recording.bytes += size;
    },
  });

  const cancel = useCallback(
    (interrupted = false) => {
      const recording = current.current;
      if (!recording || recording.controller.signal.aborted) return;
      recording.controller.abort();
      clearTimeout(recording.timer);
      recording.pcm = undefined;
      if (recording.phase === 'recording') stream.stop();
      if (recording.phase !== 'starting') {
        current.current = null;
        setCapture({ phase: 'idle' });
      }
      if (interrupted) setError(new ApiError('VOICE_RECORDING_INTERRUPTED'));
    },
    [stream],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const recording = current.current;
      if (state === 'background' || (state === 'inactive' && recording?.phase === 'recording')) cancel(true);
    });
    return () => {
      subscription.remove();
      const recording = current.current;
      current.current = null;
      if (!recording) return;
      recording.controller.abort();
      clearTimeout(recording.timer);
      recording.pcm = undefined;
      // useAudioStream releases the native stream when the screen unmounts.
    };
  }, [cancel, stream]);

  async function finish() {
    const recording = current.current;
    if (recording?.phase !== 'recording' || !recording.pcm) return;
    const pcm = recording.pcm.subarray(0, recording.bytes);
    recording.pcm = undefined;
    clearTimeout(recording.timer);
    recording.phase = 'uploading';
    setCapture({ phase: 'uploading' });
    try {
      stream.stop();
      if (!pcm.length) throw new ApiError('VOICE_TRANSCRIPT_EMPTY');
      const wave = voiceWave(pcm);
      if (!recording.target) {
        onClip(wave);
        return;
      }
      recording.timer = setTimeout(() => {
        setError(new ApiError('VOICE_TRANSCRIPTION_UNAVAILABLE'));
        cancel();
      }, 55000);
      const result = await session.transcribeVoice(wave, recording.controller.signal, recording.target);
      if (!recording.controller.signal.aborted) onTranscript(result.transcript);
    } catch (failure) {
      if (!recording.controller.signal.aborted) setError(failure);
    } finally {
      clearTimeout(recording.timer);
      if (current.current === recording) {
        current.current = null;
        setCapture({ phase: 'idle' });
      }
    }
  }

  async function start(target?: Recording['target']) {
    if (current.current) return;
    const recording: Recording = { controller: new AbortController(), target, bytes: 0, phase: 'starting' };
    current.current = recording;
    setCapture({ phase: 'starting' });
    setError(undefined);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (recording.controller.signal.aborted) return;
      if (!granted) throw new ApiError('VOICE_MICROPHONE_DENIED');
      recording.pcm = new Uint8Array(voicePcmLimit);
      await stream.start();
      if (recording.controller.signal.aborted) {
        if (current.current === recording) stream.stop();
        return;
      }
      if (stream.sampleRate !== voiceSampleRate || stream.channels !== 1) {
        stream.stop();
        throw new ApiError('VOICE_RECORDING_UNAVAILABLE');
      }
      recording.phase = 'recording';
      setCapture({ phase: 'recording', deadline: Date.now() + voiceSeconds * 1000 });
      recording.timer = setTimeout(() => void finish(), voiceSeconds * 1000);
    } catch (failure) {
      if (!recording.controller.signal.aborted) {
        setError(failure instanceof ApiError ? failure : new ApiError('VOICE_RECORDING_UNAVAILABLE'));
      }
    } finally {
      if (current.current === recording && recording.phase === 'starting') {
        current.current = null;
        setCapture({ phase: 'idle' });
      }
    }
  }

  return { ...capture, error, start, finish, cancel };
}
