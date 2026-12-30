import { StyleSheet, Text, View } from 'react-native';
import type { PropsWithChildren } from 'react';

import { fertilizerView } from '@/api/field-advisory';
import type { FertilizerInput, FertilizerResponse, IrrigationInput, IrrigationResponse } from '@/api/field-advisory';
import { SectionTitle } from '@/components/ui';
import { colors, space, surface, type } from '@/constants/theme';
import { cropDisplayName } from '@/i18n/crop-names';
import { useLanguage } from '@/i18n/language';

function ResultCard({ title, children }: PropsWithChildren<{ title: string }>) {
  return <View style={styles.card}><SectionTitle>{title}</SectionTitle>{children}</View>;
}

export function SoilResult({ input, result }: { input: FertilizerInput; result: FertilizerResponse }) {
  const { t, language } = useLanguage();
  const view = fertilizerView(result);
  return (
    <View style={styles.cards}>
      <ResultCard title={t('fieldSoilReadings')}>
        <Text style={styles.label}>{cropDisplayName(input.crop, language)}</Text>
        <Text style={styles.copy}>{t('cropNitrogen')} · {input.nitrogen} {view.npk_unit}</Text>
        <Text style={styles.copy}>{t('cropPhosphorus')} · {input.phosphorus} {view.npk_unit}</Text>
        <Text style={styles.copy}>{t('cropPotassium')} · {input.potassium} {view.npk_unit}</Text>
        <Text style={styles.copy}>{t('cropPh')} · {view.soil_ph}</Text>
        <Text style={styles.copy}>{t('fieldPhHelp')}</Text>
      </ResultCard>
      <ResultCard title={t('fertilizer')}>
        <Text style={styles.label}>{t('fieldFertilizerLimit')}</Text>
        <Text style={styles.copy}>{t('fieldLabGuidance')}</Text>
        <Text style={styles.copy}>{t('weatherAdvisoryEnglish')}</Text>
        <Text accessibilityLanguage="en" style={styles.copy}>{view.note}</Text>
      </ResultCard>
    </View>
  );
}

export function IrrigationResult({ input, result }: { input: IrrigationInput; result: IrrigationResponse }) {
  const { t, language } = useLanguage();
  return (
    <View style={styles.cards}>
      <ResultCard title={t('fieldIrrigationResult')}>
        <Text style={styles.copy}>{t('weatherAdvisoryEnglish')}</Text>
        <Text accessibilityLanguage="en" style={styles.label}>{result.status}</Text>
        <Text accessibilityLanguage="en" style={styles.copy}>{result.recommendation}</Text>
        <Text accessibilityLanguage="en" style={styles.copy}>{result.note}</Text>
      </ResultCard>
      <ResultCard title={t('fieldSubmittedConditions')}>
        <Text style={styles.label}>{cropDisplayName(input.crop, language)}</Text>
        <Text style={styles.copy}>{t('fieldMoisture')} · {input.soil_moisture}%</Text>
        <Text style={styles.copy}>{t('fieldRainfall')} · {input.rainfall_mm_7d} mm</Text>
        <Text style={styles.copy}>{t('cropTemperature')} · {input.temperature} °C</Text>
        <Text style={styles.copy}>{t('cropHumidity')} · {input.humidity}%</Text>
      </ResultCard>
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { gap: space.sm },
  card: { ...surface, padding: space.md, gap: space.sm },
  label: { ...type.label, color: colors.forest },
  copy: { ...type.body, color: colors.ink, lineHeight: 23 },
});
