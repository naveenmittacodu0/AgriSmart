import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, FeatureRow, IconTile, PageHeading, SectionTitle } from '@/components/ui';
import { colors, space, surface, type } from '@/constants/theme';
import { useLanguage } from '@/i18n/language';

const results = [
  { label: 'classification', icon: 'crops' },
  { label: 'segmentation', icon: 'focus' },
  { label: 'severity', icon: 'severity' },
  { label: 'gradCam', icon: 'heatmap' },
  { label: 'treatment', icon: 'treatment' },
] as const;

export default function ScanScreen() {
  const { t } = useLanguage();
  return (
    <Screen>
      <PageHeading title={t('scanTitle')} description={t('scanIntro')} />
      <View style={styles.capture}>
        <View style={styles.preview}>
          <IconTile icon="focus" />
          <Text style={styles.label}>{t('scanPreview')}</Text>
          <Text style={[styles.body, styles.center]}>{t('scanEmpty')}</Text>
        </View>
        <View style={styles.actions}>
          <ActionButton icon="scan" label={t('takePhoto')} disabled expand />
          <ActionButton icon="image" label={t('chooseImage')} disabled expand />
        </View>
        <Text style={styles.body}>{t('scanUnavailable')}</Text>
        <Text style={styles.body}>{t('imageGuide')}</Text>
      </View>
      <View style={styles.results}>
        <SectionTitle>{t('scanResults')}</SectionTitle>
        <StatusCard title={t('unavailable')} description={t('noAnalysis')} icon="focus" />
        {results.map(({ label, icon }) => (
          <FeatureRow key={label} title={t(label)} status={t('pending')} icon={icon} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  capture: { ...surface, padding: space.md, gap: space.md },
  preview: {
    ...surface, borderStyle: 'dashed', backgroundColor: colors.background,
    minHeight: 172, padding: space.md, alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  label: { ...type.label, color: colors.ink },
  body: { ...type.small, color: colors.muted, lineHeight: 21 },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  results: { gap: space.sm },
});
