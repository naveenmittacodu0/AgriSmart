import Constants from 'expo-constants';
import { useLocalSearchParams } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { assistantTechnologies } from '@/api/assistant-technologies';
import { BackendConnection } from '@/components/backend-connection';
import { AppIcon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { FeatureRow, PageHeading, SectionTitle } from '@/components/ui';
import { colors, iconSize, radius, space, surface, touchTarget, type } from '@/constants/theme';
import { languageOptions, useLanguage } from '@/i18n/language';

export default function ProfileScreen() {
  const { t, language, ready, error, selectLanguage } = useLanguage();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { answers, transcription } = useSyncExternalStore(
    assistantTechnologies.subscribe, assistantTechnologies.getSnapshot, assistantTechnologies.getSnapshot,
  );
  const version = Constants.expoConfig?.version;
  const showRecordsFirst = section === 'history' || section === 'reports';

  const records = (
    <View style={styles.section}>
      <SectionTitle>{t('records')}</SectionTitle>
      <FeatureRow title={t('futureProfile')} status={t('pending')} icon="profile" />
      <FeatureRow title={t('history')} status={t('pending')} icon="history" highlighted={section === 'history'} />
      <FeatureRow title={t('reports')} status={t('pending')} icon="file" highlighted={section === 'reports'} />
    </View>
  );

  return (
    <Screen key={section} resetOnFocus>
      <PageHeading title={t('profileTitle')} description={t('profileIntro')} />
      {showRecordsFirst && records}

      <View style={styles.preferences}>
        <SectionTitle>{t('language')}</SectionTitle>
        <Text style={styles.body}>{ready ? t('languageHint') : t('loadingSettings')}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('language')} style={styles.section}>
          {languageOptions.map(({ code, label }) => {
            const selected = code === language;
            return (
              <Pressable
                key={code}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: !ready }}
                disabled={!ready}
                onPress={() => selectLanguage(code)}
                style={({ pressed }) => [styles.language, selected && styles.selected, pressed && styles.pressed]}>
                <Text style={styles.label}>{label}</Text>
                <AppIcon name={selected ? 'selected' : 'unselected'} color={selected ? colors.forest : colors.muted} size={iconSize.md} />
              </Pressable>
            );
          })}
        </View>
        {error && (
          <StatusCard
            icon="alert"
            tone="error"
            title={t(error === 'read' ? 'languageReadError' : 'languageWriteError')}
          />
        )}
      </View>

      <BackendConnection />
      {!showRecordsFirst && records}

      <View style={styles.section}>
        <SectionTitle>{t('about')}</SectionTitle>
        <FeatureRow title="AgriSmart" description={t('aboutDescription')} icon="info"
          status={version ? `${t('version')} ${version}` : undefined} />
        <SectionTitle>{t('aiTechnologies')}</SectionTitle>
        <FeatureRow title={t('aiAnswers')} description={`${answers?.model ?? 'openai/gpt-oss-120b'} · GroqCloud`}
          status={t(answers ? 'aiReported' : 'aiDemoSetup')} icon="assistant" />
        <FeatureRow title={t('aiTranscription')} description={`${transcription?.model ?? 'whisper-large-v3-turbo'} · GroqCloud`}
          status={t(transcription ? 'aiReported' : 'aiDemoSetup')} icon="microphone" />
        <FeatureRow title={t('aiPlayback')} description={t('aiDeviceSpeech')} icon="speaker" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preferences: { ...surface, padding: space.md, gap: space.sm },
  section: { gap: space.sm },
  body: { ...type.body, color: colors.muted, lineHeight: 24 },
  language: {
    borderColor: colors.outline, borderWidth: 1, borderRadius: radius.control,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: space.sm, minHeight: touchTarget, padding: space.sm,
  },
  selected: { borderColor: colors.forest, backgroundColor: colors.sageTint },
  pressed: { opacity: 0.75 },
  label: { ...type.label, color: colors.ink, flex: 1 },
});
