import { StyleSheet, Text, View } from 'react-native';

import type { CropRequest, CropResponse } from '@/api/crop-recommendation';
import { IconTile, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { cropDisplayName } from '@/i18n/crop-names';
import { useLanguage } from '@/i18n/language';

import { cropFieldOrder, cropFields } from './form';

export function CropResult({ input, result }: { input: CropRequest; result: CropResponse }) {
  const { language, t } = useLanguage();
  const recommended = cropDisplayName(result.recommended_crop, language);
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 2 });
  const formatScore = (score: number) => percent.format(score / 100);

  return (
    <View style={styles.card}>
      <View style={styles.summary} accessibilityLiveRegion="polite">
        <IconTile icon="crops" />
        <View style={styles.identity}>
          <Text style={styles.caption}>{t('cropRecommended')}</Text>
          <Text accessibilityRole="header" style={styles.name}>{recommended}</Text>
          {recommended.toLowerCase() !== result.recommended_crop &&
            <Text style={styles.caption}>{result.recommended_crop}</Text>}
        </View>
        <View style={styles.score}>
          <Text style={styles.scoreValue}>{formatScore(result.confidence)}</Text>
          <Text style={styles.caption}>{t('cropConfidence')}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle>{t('cropTopRecommendations')}</SectionTitle>
        {result.top_recommendations.map(({ crop, confidence }, index) => (
          <View key={`${crop}-${index}`} style={styles.row}>
            <Text style={styles.rank}>{index + 1}</Text>
            <Text style={styles.rowLabel}>{cropDisplayName(crop, language)}</Text>
            <Text style={styles.value}>{formatScore(confidence)}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.note}>{t('cropScoreNote')}</Text>

      <View style={styles.section}>
        <SectionTitle>{t('cropSubmittedValues')}</SectionTitle>
        {cropFieldOrder.map((field) => (
          <View key={field} style={styles.row}>
            <Text style={styles.rowLabel}>{t(cropFields[field].label)}</Text>
            <Text style={styles.value}>{String(input[field])}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surface, gap: space.lg, padding: space.md },
  summary: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  identity: { flexGrow: 1, flexShrink: 1, flexBasis: 100, gap: space.xs },
  name: { ...type.display, color: colors.deepForest },
  caption: { ...type.small, color: colors.muted },
  score: { backgroundColor: colors.sageTint, borderRadius: radius.control, padding: space.sm, maxWidth: '100%' },
  scoreValue: { ...type.heading, color: colors.forest },
  section: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, borderBottomWidth: 1,
    borderBottomColor: colors.outline, paddingVertical: space.sm },
  rank: { ...type.label, color: colors.forest, minWidth: 20 },
  rowLabel: { ...type.body, color: colors.ink, flex: 1 },
  value: { ...type.label, color: colors.ink, textAlign: 'right', maxWidth: '48%', fontVariant: ['tabular-nums'] },
  note: { ...type.small, color: colors.amberInk, lineHeight: 21, padding: space.sm,
    backgroundColor: colors.amberTint, borderRadius: radius.control },
});
