import { setStringAsync } from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { assistantErrorMessage } from '@/api/assistant';
import type { AssistantResponse } from '@/api/assistant';
import { StatusCard } from '@/components/status-card';
import { ActionButton } from '@/components/ui';
import { colors, radius, space, type } from '@/constants/theme';
import { useLanguage } from '@/i18n/language';

import type { Turn } from './conversation';
import { AnswerContent } from './answer-content';
import { parseAnswerMarkdown, plainAnswer } from './markdown';

function AssistantAnswer({ response }: { response: AssistantResponse }) {
  const { t } = useLanguage();
  const [copyState, setCopyState] = useState<'copied' | 'failed' | null>(null);
  const [linkError, setLinkError] = useState(false);
  const blocks = useMemo(() => parseAnswerMarkdown(response.answer), [response.answer]);
  const model = response.model === 'openai/gpt-oss-120b' ? 'GPT-OSS 120B' : response.model;

  async function copyAnswer() {
    try {
      setCopyState(await setStringAsync(plainAnswer(blocks), { android: { isSensitive: true } }) ? 'copied' : 'failed');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <View style={[styles.bubble, styles.answer]}>
      <Text style={styles.label}>{t('assistantTitle')}</Text>
      <AnswerContent blocks={blocks} onLinkError={() => setLinkError(true)} />
      <Text style={styles.note}>{t('assistantModel')} · {model} · GroqCloud</Text>
      <View style={styles.actions}>
        <ActionButton label={t('assistantCopy')} onPress={() => { void copyAnswer(); }} />
      </View>
      {copyState && <Text accessibilityLiveRegion="polite" style={styles.note}>
        {t(copyState === 'copied' ? 'assistantCopied' : 'assistantCopyFailed')}
      </Text>}
      {linkError && <Text accessibilityLiveRegion="polite" style={styles.note}>{t('assistantLinkFailed')}</Text>}
    </View>
  );
}

export function AssistantMessage({ turn, retry, cancel, waiting }: {
  turn: Turn; retry?: () => void; cancel: () => void; waiting: boolean;
}) {
  const { t } = useLanguage();
  const issue = turn.state === 'failed' ? assistantErrorMessage(turn.failure) : null;

  return (
    <View style={styles.turn}>
      <View style={[styles.bubble, styles.question]}>
        <Text style={styles.label}>{t('assistantYou')}</Text>
        <Text selectable style={styles.body}>{turn.question}</Text>
      </View>
      {turn.state === 'answered' && <AssistantAnswer response={turn.response} />}
      {turn.state === 'pending' && <>
        <StatusCard icon="assistant" tone="loading" title={t('assistantThinking')} />
        <View style={styles.actions}><ActionButton label={t('assistantCancel')} onPress={cancel} /></View>
      </>}
      {issue && <StatusCard icon="alert" tone="error" title={t('assistantSendFailed')} description={t(issue)} />}
      {turn.state === 'cancelled' && <Text accessibilityLiveRegion="polite" style={styles.note}>{t('assistantCancelled')}</Text>}
      {retry && (turn.state === 'failed' || turn.state === 'cancelled') && (
        <View style={styles.actions}><ActionButton label={t('assistantRetry')} onPress={retry} disabled={waiting} /></View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  turn: { gap: space.sm },
  bubble: { borderRadius: radius.control, gap: space.xs, padding: space.sm },
  question: { alignSelf: 'flex-end', maxWidth: '93%', backgroundColor: colors.sageTint },
  answer: { alignSelf: 'stretch', backgroundColor: colors.background },
  label: { ...type.label, color: colors.forest },
  body: { ...type.body, color: colors.ink, lineHeight: 24 },
  note: { ...type.small, color: colors.muted, lineHeight: 21 },
  actions: { alignSelf: 'flex-start' },
});
