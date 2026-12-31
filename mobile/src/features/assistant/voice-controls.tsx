import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer,
  useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, Keyboard, Linking, Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { buildAssistantRequest } from '@/api/assistant';
import type { AnswerLanguage } from '@/api/assistant';
import { ActionButton, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { languageOptions, useLanguage } from '@/i18n/language';

import { createVoiceRecording } from './voice-recording';

export const nativeVoice = Platform.OS === 'android' || Platform.OS === 'ios';
const recordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64_000 };
const normalAudio = { allowsRecording: false, allowsBackgroundRecording: false, shouldPlayInBackground: false };

function deleteRecording(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // App cache may already have been cleared.
  }
}

export function useVoiceControls(stopSpeech: () => Promise<void>) {
  const recorder = useAudioRecorder(recordingOptions);
  const player = useAudioPlayer(null);
  const preview = useMemo(() => {
    let version = 0;
    return {
      stop() {
        version++;
        if (nativeVoice) player.pause();
      },
      async play(uri: string, isCurrent: () => boolean) {
        const requested = ++version;
        await stopSpeech();
        if (version !== requested || !isCurrent()) return;
        player.replace(uri);
        player.play();
      },
    };
  }, [player, stopSpeech]);
  const stopPreview = preview.stop;
  const recording = useMemo(() => createVoiceRecording({
    async start(isCurrent) {
      stopPreview();
      await stopSpeech();
      if (!isCurrent()) return 'cancelled';
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) return permission.canAskAgain ? 'denied' : 'settings';
      if (!isCurrent() || AppState.currentState === 'background') return 'cancelled';
      try {
        await setAudioModeAsync({ ...normalAudio, allowsRecording: true });
        await recorder.prepareToRecordAsync();
        if (!isCurrent() || AppState.currentState === 'background') {
          try { await recorder.stop(); } catch { /* A prepared recorder may have no samples. */ }
          if (recorder.uri) deleteRecording(recorder.uri);
          await setAudioModeAsync(normalAudio);
          return 'cancelled';
        }
        // Leave headroom for the final AAC frame at the 30-second server limit.
        recorder.record({ forDuration: 29.8 });
        return 'started';
      } catch (error) {
        try { await recorder.stop(); } catch { /* Preparation may have failed. */ }
        if (recorder.uri) deleteRecording(recorder.uri);
        await setAudioModeAsync(normalAudio).catch(() => {});
        throw error;
      }
    },
    async finish(automaticUri) {
      let uri = automaticUri ?? recorder.uri;
      try {
        if (!automaticUri) await recorder.stop();
        uri = automaticUri ?? recorder.uri ?? uri;
        if (!uri) return null;
        const file = new File(uri);
        return { uri, size: file.size || 0, readBytes: () => file.bytes() };
      } catch (error) {
        if (uri) deleteRecording(uri);
        throw error;
      } finally {
        await setAudioModeAsync(normalAudio).catch(() => {});
      }
    },
    delete(clip) {
      stopPreview();
      player.replace(null);
      deleteRecording(clip.uri);
    },
  }), [player, recorder, stopPreview, stopSpeech]);

  const playPreview = useCallback(() => {
    const clip = recording.getSnapshot().clip;
    if (!clip) return Promise.resolve();
    return preview.play(clip.uri, () => {
      const current = recording.getSnapshot();
      return current.clip === clip && (current.phase === 'ready' || current.phase === 'review');
    });
  }, [preview, recording]);

  useEffect(() => {
    if (!nativeVoice) return;
    const listener = recorder.addListener('recordingStatusUpdate', (event) => {
      if (event.hasError) void recording.recordingFailed(event.url ?? undefined);
      else if (event.isFinished) void recording.finish(event.url ?? undefined);
    });
    return () => listener.remove();
  }, [recorder, recording]);

  return { recording, recorder, player, playPreview, stopPreview };
}

type VoiceControlsProps = ReturnType<typeof useVoiceControls> & {
  language: AnswerLanguage;
  available: boolean;
  canSend: boolean;
  autoPlay: boolean;
  setAutoPlay: (value: boolean) => void;
  sendQuestion: (text: string, language: AnswerLanguage) => unknown;
};

export function VoiceControls({
  recording, recorder, player, playPreview, stopPreview, language, available, canSend, autoPlay, setAutoPlay, sendQuestion,
}: VoiceControlsProps) {
  const { t } = useLanguage();
  const voice = useSyncExternalStore(recording.subscribe, recording.getSnapshot, recording.getSnapshot);
  const input = useAudioRecorderState(recorder, 250);
  const preview = useAudioPlayerStatus(player);
  const [clock, setClock] = useState(0);
  const [playFailed, setPlayFailed] = useState(false);
  const waiting = voice.retryAt > clock;
  const transcriptError = buildAssistantRequest(voice.text, voice.language).error;
  const recordedLanguage = languageOptions.find((option) => option.code === voice.language)?.label;
  const seconds = Math.min(30, Math.floor(input.durationMillis / 1000));

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.max(0, Math.min(2_147_483_647, voice.retryAt - Date.now())));
    return () => clearTimeout(timer);
  }, [waiting, clock, voice.retryAt]);

  function discard() {
    setPlayFailed(false);
    void recording.clear();
  }

  return (
    <View style={styles.card}>
      <SectionTitle>{t('voiceTitle')}</SectionTitle>
      {voice.phase === 'idle' && <ActionButton icon="microphone" label={t('voiceRecord')} primary
        disabled={!available} onPress={() => { Keyboard.dismiss(); void recording.start(language); }} />}
      {(voice.phase === 'starting' || voice.phase === 'recording' || voice.phase === 'finishing') && <>
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {t(voice.phase === 'starting' ? 'voiceStarting' : voice.phase === 'finishing' ? 'voiceFinishing' : 'voiceRecording')}
        </Text>
        {voice.phase === 'recording' && <Text style={styles.timer}>0:{String(seconds).padStart(2, '0')} / 0:30</Text>}
        {voice.phase !== 'finishing' && <View style={styles.actions}>
          {voice.phase === 'recording' && <ActionButton icon="stop" label={t('voiceStop')} primary
            onPress={() => { void recording.finish(); }} />}
          <ActionButton label={t('voiceCancel')} onPress={discard} />
        </View>}
      </>}
      {voice.clip && <Text style={styles.note}>{t('voiceLanguage')} {recordedLanguage}</Text>}
      {(voice.phase === 'ready' || voice.phase === 'review') && <View style={styles.actions}>
        <ActionButton icon={preview.playing ? 'stop' : 'speaker'} label={t(preview.playing ? 'voicePreviewStop' : 'voicePreview')}
          onPress={() => {
            setPlayFailed(false);
            if (preview.playing) stopPreview();
            else void playPreview().catch(() => setPlayFailed(true));
          }} />
        <ActionButton label={t('voiceDelete')} onPress={discard} />
      </View>}
      {voice.phase === 'ready' && <>
        <Text style={styles.note}>{t('voicePrivacy')}</Text>
        <ActionButton label={t('voiceTranscribe')} primary disabled={!available || waiting}
          onPress={() => { stopPreview(); void recording.transcribe(); }} />
        {waiting && <Text style={styles.note}>{t('apiRetryWait')}</Text>}
      </>}
      {voice.phase === 'uploading' && <>
        <Text style={styles.note} accessibilityLiveRegion="polite">{t('voiceUploading')}</Text>
        <ActionButton label={t('voiceCancelUpload')} onPress={recording.cancelUpload} />
      </>}
      {voice.phase === 'review' && <>
        <Text style={styles.note}>{t('voiceReview')}</Text>
        <TextInput multiline value={voice.text} onChangeText={recording.edit} maxLength={4000}
          accessibilityLabel={t('voiceTranscript')} style={styles.input} />
        {transcriptError && <Text style={styles.note} accessibilityLiveRegion="polite">{t(transcriptError)}</Text>}
        <ActionButton icon="send" label={t('voiceConfirm')} primary disabled={!canSend || !!transcriptError}
          onPress={() => { if (recording.confirm(sendQuestion)) Keyboard.dismiss(); }} />
      </>}
      {(voice.error || playFailed || (voice.clip && preview.error)) && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>{t(voice.error ?? 'voicePreviewFailed')}</Text>
      )}
      {voice.error === 'voicePermissionSettings' && <ActionButton label={t('voiceOpenSettings')}
        onPress={() => { void Linking.openSettings().catch(() => {}); }} />}
      <View style={styles.setting}>
        <Text style={styles.note}>{t('voiceAutoPlay')}</Text>
        <Switch accessibilityLabel={t('voiceAutoPlay')} value={autoPlay} onValueChange={setAutoPlay} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surface, gap: space.sm, padding: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  setting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  note: { ...type.small, color: colors.muted, lineHeight: 21, flexShrink: 1 },
  error: { ...type.small, color: colors.danger, lineHeight: 21 },
  timer: { ...type.heading, color: colors.forest, fontVariant: ['tabular-nums'] },
  input: { ...type.body, color: colors.ink, borderColor: colors.outline, borderWidth: 1,
    borderRadius: radius.control, minHeight: 80, maxHeight: 200, textAlignVertical: 'top', padding: space.sm },
});
