import { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, IconTile, PageHeading, SectionTitle } from '@/components/ui';
import { apiConfiguration } from '@/config/api';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { useLanguage } from '@/i18n/language';

const suggestions = ['suggestionSoil', 'suggestionLeaf', 'suggestionWater'] as const;

export default function AssistantScreen() {
  const { t, ready } = useLanguage();
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const length = draft.trim().length;
  const short = length > 0 && length < 3;
  const invalidConfiguration = apiConfiguration.status === 'invalid';

  return (
    <Screen>
      <PageHeading title={t('assistantTitle')} description={t('assistantIntro')} />

      <View style={styles.conversation}>
        <SectionTitle>{t('conversation')}</SectionTitle>
        <View style={styles.empty}>
          <IconTile icon="contact" />
          <Text style={styles.emptyText}>{t('conversationEmpty')}</Text>
        </View>
      </View>

      {!ready ? (
        <StatusCard title={t('loadingSettings')} icon="plug" tone="loading" />
      ) : (
        <StatusCard
          icon={invalidConfiguration ? 'alert' : 'plug'}
          tone={invalidConfiguration ? 'error' : 'warning'}
          title={t('assistantUnavailable')}
          description={t(invalidConfiguration ? 'assistantConfigError' : 'assistantOfflineBody')}
        />
      )}

      <View style={styles.section}>
        <SectionTitle>{t('assistantSuggestions')}</SectionTitle>
        <View style={styles.suggestions}>
          {suggestions.map((key) => (
            <ActionButton key={key} label={t(key)} onPress={() => setDraft(t(key))} />
          ))}
        </View>
      </View>

      <View style={styles.composer}>
        <Text style={styles.inputLabel}>{t('question')}</Text>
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
          style={[styles.input, focused && styles.focused, short && styles.invalid]}
          value={draft}
        />
        {short && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>{t('questionShort')}</Text>
        )}
        <View style={styles.actions}>
          {focused && <ActionButton icon="keyboard" label={t('closeKeyboard')} onPress={Keyboard.dismiss} />}
          <ActionButton icon="send" label={t('send')} disabled />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  conversation: { ...surface, gap: space.md, padding: space.md },
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 72 },
  emptyText: { ...type.body, color: colors.muted, flex: 1, lineHeight: 24 },
  section: { gap: space.sm },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  composer: { ...surface, padding: space.md, gap: space.sm },
  inputLabel: { ...type.label, color: colors.ink },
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
