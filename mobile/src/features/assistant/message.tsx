import { setStringAsync } from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { assistantErrorMessage } from '@/api/assistant';
import { StatusCard } from '@/components/status-card';
import { ActionButton } from '@/components/ui';
import { colors, radius, space, type } from '@/constants/theme';
import { useLanguage } from '@/i18n/language';

import type { Turn } from './conversation';
import { AnswerContent } from './answer-content';
import { parseAnswerMarkdown, plainAnswer } from './markdown';

function AssistantAnswer({ answer }: { answer: string }) {
  const { t } = useLanguage();
  const [copyState, setCopyState] = useState<'copied' | 'failed' | null>(null);
  const [linkError, setLinkError] = useState(false);
  const blocks = useMemo(() => parseAnswerMarkdown(answer), [answer]);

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

export function AssistantMessage({ turn, retry, cancel, waiting, playback }: {
  turn: Turn; retry?: () => void; cancel: () => void; waiting: boolean;
  playback?: { active: boolean; disabled: boolean; replay: boolean; error: 'noVoice' | 'error' | null; toggle: () => void };
}) {
  const { t } = useLanguage();
  const issue = turn.state === 'failed' ? assistantErrorMessage(turn.failure) : null;

  return (
    <View style={styles.turn}>
      <View style={[styles.bubble, styles.question]}>
        <Text style={styles.label}>{t('assistantYou')}</Text>
        <Text selectable style={styles.body}>{turn.question}</Text>
      </View>
      {turn.state === 'answered' && <AssistantAnswer answer={turn.response.answer} />}
      {turn.state === 'answered' && playback && <View style={styles.actions}>
        <ActionButton icon={playback.active ? 'stop' : 'speaker'} disabled={playback.disabled}
          label={t(playback.active ? 'voiceSpeechStop' : playback.replay ? 'voiceReplay' : 'voiceListen')}
          onPress={playback.toggle} />
        {playback.error && <Text accessibilityLiveRegion="polite" style={styles.note}>
          {t(playback.error === 'noVoice' ? 'voiceNoDeviceVoice' : 'voiceSpeechFailed')}
        </Text>}
      </View>}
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
