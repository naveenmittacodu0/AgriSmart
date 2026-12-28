import { StyleSheet, Text, View } from 'react-native';

import type { DiseaseResponse } from '@/api/disease-detection';
import { IconTile, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, type } from '@/constants/theme';
import { diseaseDisplayName } from '@/i18n/disease-names';
import { useLanguage } from '@/i18n/language';

export function DiseaseResult({ result }: { result: DiseaseResponse }) {
  const { language, t } = useLanguage();
  const prediction = diseaseDisplayName(result.predicted_disease, language);
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 2 });

  return (
    <View style={styles.card}>
      <View style={styles.summary} accessibilityLiveRegion="polite">
        <IconTile icon="crops" />
        <View style={styles.identity}>
          <Text style={styles.caption}>{t('classification')}</Text>
          {prediction.crop && <Text style={styles.crop}>{prediction.crop}</Text>}
          <Text accessibilityRole="header" style={styles.disease}>{prediction.disease}</Text>
          <Text style={styles.caption}>{result.predicted_disease}</Text>
        </View>
        <View style={styles.score}>
          <Text style={styles.scoreValue}>{percent.format(result.confidence / 100)}</Text>
          <Text style={styles.caption}>{t('cropConfidence')}</Text>
        </View>
      </View>

      <SectionTitle>{t('scanAlternatives')}</SectionTitle>
      {result.top_predictions.slice(1).map(({ disease, confidence }, index) => {
        const name = diseaseDisplayName(disease, language);
        return (
          <View key={`${disease}-${index}`} style={styles.row}>
            <Text style={styles.rank}>{index + 2}</Text>
            <View style={styles.identity}>
              <Text style={styles.crop}>{name.disease}</Text>
              {name.crop && <Text style={styles.caption}>{name.crop}</Text>}
            </View>
            <Text style={styles.crop}>{percent.format(confidence / 100)}</Text>
          </View>
        );
      })}
      <Text style={styles.note}>{t('scanScoreNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surface, padding: space.md, gap: space.sm },
  summary: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  identity: { flexGrow: 1, flexShrink: 1, flexBasis: 100, gap: space.xs },
  caption: { ...type.small, color: colors.muted },
  crop: { ...type.label, color: colors.ink },
  disease: { ...type.heading, color: colors.deepForest },
  score: { backgroundColor: colors.sageTint, borderRadius: radius.control, padding: space.sm, maxWidth: '100%' },
  scoreValue: { ...type.heading, color: colors.forest },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: space.sm,
    borderBottomWidth: 1, borderBottomColor: colors.outline },
  rank: { ...type.label, color: colors.forest, minWidth: 20 },
  note: { ...type.small, color: colors.amberInk, lineHeight: 21, padding: space.sm,
    backgroundColor: colors.amberTint, borderRadius: radius.control },
});
