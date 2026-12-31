import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentRef } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { assistantDraftLimit, buildAssistantRequest } from '@/api/assistant';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, IconTile, PageHeading, SectionTitle } from '@/components/ui';
import { apiConfiguration } from '@/config/api';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { createConversation } from '@/features/assistant/conversation';
import { AssistantMessage } from '@/features/assistant/message';
import { useLanguage } from '@/i18n/language';

const suggestions = ['suggestionSoil', 'suggestionLeaf', 'suggestionWater'] as const;

export default function AssistantScreen() {
  const { t, language, ready } = useLanguage();
  const [conversation] = useState(createConversation);
  const { turns, retryAt } = useSyncExternalStore(conversation.subscribe, conversation.getSnapshot, conversation.getSnapshot);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [clock, setClock] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const draftCheck = buildAssistantRequest(draft, language);
  const inputError = draft && draftCheck.error;
  const configured = apiConfiguration.status === 'configured';
  const loading = turns.at(-1)?.state === 'pending';
  const waiting = retryAt > clock;

  useFocusEffect(useCallback(() => () => conversation.cancel(), [conversation]));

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
