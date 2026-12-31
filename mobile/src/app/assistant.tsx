import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentRef } from 'react';
import { AppState, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { assistantDraftLimit, buildAssistantRequest } from '@/api/assistant';
import type { AnswerLanguage } from '@/api/assistant';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, IconTile, PageHeading, SectionTitle } from '@/components/ui';
import { apiConfiguration } from '@/config/api';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { createConversation } from '@/features/assistant/conversation';
import type { Turn } from '@/features/assistant/conversation';
import { spokenAnswer } from '@/features/assistant/markdown';
import { AssistantMessage } from '@/features/assistant/message';
import { createSpeech } from '@/features/assistant/speech';
import { nativeVoice, useVoiceControls, VoiceControls } from '@/features/assistant/voice-controls';
import { useLanguage } from '@/i18n/language';

const suggestions = ['suggestionSoil', 'suggestionLeaf', 'suggestionWater'] as const;

export default function AssistantScreen() {
  const { t, language, ready } = useLanguage();
  const [conversation] = useState(createConversation);
  const { turns, retryAt } = useSyncExternalStore(conversation.subscribe, conversation.getSnapshot, conversation.getSnapshot);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [clock, setClock] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [speech] = useState(() => createSpeech(Speech));
  const playback = useSyncExternalStore(speech.subscribe, speech.getSnapshot, speech.getSnapshot);
  const voiceControls = useVoiceControls(speech.stop);
  const { recording, stopPreview } = voiceControls;
  const { phase } = useSyncExternalStore(recording.subscribe, recording.getSnapshot, recording.getSnapshot);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const screenActive = useRef(false);
  const lastAnswered = useRef(0);
  const draftCheck = buildAssistantRequest(draft, language);
  const inputError = draft && draftCheck.error;
  const configured = apiConfiguration.status === 'configured';
  const loading = turns.at(-1)?.state === 'pending';
  const waiting = retryAt > clock;
  const captureInProgress = phase === 'starting' || phase === 'recording' || phase === 'finishing';

  const resetAudio = useCallback(() => {
    if (!nativeVoice) return;
    stopPreview();
    void speech.stop().catch(() => {});
    void recording.clear();
  }, [recording, speech, stopPreview]);

  useFocusEffect(useCallback(() => {
    screenActive.current = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') resetAudio();
    });
    return () => {
      screenActive.current = false;
      subscription.remove();
      resetAudio();
      conversation.cancel();
    };
  }, [conversation, resetAudio]));

  const playAnswer = useCallback((turn: Extract<Turn, { state: 'answered' }>) => {
    const current = recording.getSnapshot().phase;
    if (!screenActive.current || current === 'starting' || current === 'recording' || current === 'finishing') return;
    stopPreview();
    void speech.start(turn.id, spokenAnswer(turn.response.answer), turn.language);
  }, [recording, speech, stopPreview]);

  useEffect(() => {
    const latest = turns.at(-1);
    if (latest?.state !== 'answered' || latest.id <= lastAnswered.current) return;
    lastAnswered.current = latest.id;
    if (nativeVoice && autoPlay && AppState.currentState === 'active') playAnswer(latest);
  }, [autoPlay, playAnswer, turns]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.max(0, Math.min(2_147_483_647, retryAt - Date.now())));
    return () => clearTimeout(timer);
  }, [clock, retryAt, waiting]);

  useEffect(() => {
    if (turns.at(-1)?.state !== 'pending') return;
    const scrollFrame = requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(scrollFrame);
  }, [turns]);

  function submit() {
    if (!configured || !ready || !conversation.ask(draft, language)) return;
    setDraft('');
    Keyboard.dismiss();
  }

  function clear() {
    resetAudio();
    conversation.clear();
    setDraft('');
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  return (
    <Screen scrollRef={scroll}>
      <PageHeading title={t('assistantTitle')} description={t('assistantIntro')} />
      <Text style={styles.note}>{t('assistantGuidance')}</Text>

      <View style={styles.conversation}>
        <View style={styles.conversationHeader}>
          <SectionTitle>{t('conversation')}</SectionTitle>
          {!!(turns.length || draft) && <ActionButton label={t('assistantNew')} onPress={clear} />}
        </View>
        <Text style={styles.note}>{t('assistantSingleQuestion')}</Text>
        {turns.length ? turns.map((turn, index) => (
          <AssistantMessage key={turn.id} turn={turn} waiting={waiting} cancel={conversation.cancel}
            playback={nativeVoice && turn.state === 'answered' ? {
              active: playback.id === turn.id && playback.status === 'playing',
              disabled: captureInProgress, replay: playback.lastPlayedId === turn.id,
              error: playback.id === turn.id && (playback.status === 'noVoice' || playback.status === 'error')
                ? playback.status : null,
              toggle: () => {
                if (playback.id === turn.id && playback.status === 'playing') void speech.stop().catch(() => {});
                else playAnswer(turn);
              },
            } : undefined}
            retry={index === turns.length - 1 ? () => { void conversation.retry(); } : undefined} />
        )) : (
          <View style={styles.empty}>
            <IconTile icon="contact" />
            <Text style={styles.emptyText}>{t('conversationEmpty')}</Text>
          </View>
        )}
      </View>

      {!ready ? (
        <StatusCard title={t('loadingSettings')} icon="plug" tone="loading" />
      ) : !configured && (
        <StatusCard
          icon="plug"
          tone="warning"
          title={t('assistantUnavailable')}
          description={t(apiConfiguration.status === 'invalid' ? 'connectionInvalid' : 'connectionMissing')}
        />
      )}

      {!turns.length && <View style={styles.section}>
        <SectionTitle>{t('assistantSuggestions')}</SectionTitle>
        <View style={styles.suggestions}>
          {suggestions.map((key) => (
            <ActionButton key={key} label={t(key)} onPress={() => setDraft(t(key))} />
          ))}
        </View>
      </View>}

      <View style={styles.composer}>
        <Text style={styles.inputLabel}>{t('question')}</Text>
        <Text style={styles.note}>{t('assistantPrivacy')}</Text>
        <TextInput
          accessibilityLabel={t('question')}
          maxLength={2000}
          multiline
          onBlur={() => setFocused(false)}
          onChangeText={setDraft}
          onFocus={() => setFocused(true)}
          placeholder={t('questionPlaceholder')}
          placeholderTextColor={colors.muted}
          selectionColor={colors.sage}
          style={[styles.input, focused && styles.focused, !!inputError && styles.invalid]}
          value={draft}
        />
        {inputError && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {t(inputError)}{inputError === 'assistantQuestionLong' ? ` ${assistantDraftLimit(language)}` : ''}
          </Text>
        )}
        {waiting && <Text accessibilityLiveRegion="polite" style={styles.note}>{t('apiRetryWait')}</Text>}
        <View style={styles.actions}>
          {focused && <ActionButton icon="keyboard" label={t('closeKeyboard')} onPress={Keyboard.dismiss} />}
          <ActionButton icon="send" label={t('send')} primary
            disabled={!configured || !ready || !!draftCheck.error || loading || waiting} onPress={submit} />
        </View>
      </View>
      {nativeVoice && <VoiceControls {...voiceControls} language={language} available={configured && ready}
        canSend={configured && ready && !loading && !waiting} autoPlay={autoPlay} setAutoPlay={setAutoPlay}
        sendQuestion={(question: string, recordedLanguage: AnswerLanguage) => conversation.ask(question, recordedLanguage)} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  conversation: { ...surface, gap: space.md, padding: space.md },
  conversationHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 72 },
  emptyText: { ...type.body, color: colors.muted, flex: 1, lineHeight: 24 },
  section: { gap: space.sm },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  composer: { ...surface, padding: space.md, gap: space.sm },
  inputLabel: { ...type.label, color: colors.ink },
  note: { ...type.small, color: colors.muted, lineHeight: 21 },
  input: {
    ...type.body, color: colors.ink, backgroundColor: colors.background,
    borderColor: colors.outline, borderRadius: radius.control, borderWidth: 1,
    minHeight: 100, maxHeight: 200, padding: space.sm, textAlignVertical: 'top',
  },
  focused: { borderColor: colors.forest },
  invalid: { borderColor: colors.danger },
  error: { ...type.small, color: colors.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.sm },
});
