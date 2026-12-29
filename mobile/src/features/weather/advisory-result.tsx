import { StyleSheet, Text, View } from 'react-native';

import type { AdvisoryResponse } from '@/api/weather';
import { StatusCard } from '@/components/status-card';
import { SectionTitle } from '@/components/ui';
import { colors, space, surface, type } from '@/constants/theme';
import type { TranslationKey } from '@/i18n/en';

export function AdvisoryResult({ result, t }: { result: AdvisoryResponse; t: (key: TranslationKey) => string }) {
  const { alerts, tips, suitability, soil_context, risk_note } = result.advisory;
  const context = [result.location.label, suitability.crop, suitability.growth_stage].filter(Boolean).join(' · ');
  return (
    <View style={styles.section}>
      <StatusCard title={t('weatherAdvisoryReady')} description={context} icon="info" />
      <Text style={styles.copy}>{t('weatherAdvisoryEnglish')}</Text>
      {result.weather.cache === 'stale' && <Text style={styles.copy}>{t('weatherOlderData')}</Text>}
      <SectionTitle>{t('weatherAdvisoryAlerts')}</SectionTitle>
      {alerts.length === 0 && <Text style={styles.copy}>{t('weatherNoAdvisoryAlerts')}</Text>}
      {alerts.map((alert, index) => (
        <StatusCard key={`${alert.topic}-${index}`} title={alert.topic} description={alert.message}
          icon={alert.level === 'watch' ? 'alert' : 'info'} tone={alert.level === 'watch' ? 'warning' : 'neutral'} />
      ))}
      <SectionTitle>{t('weatherFieldAdvice')}</SectionTitle>
      {tips.length === 0 && <Text style={styles.copy}>{t('weatherNoAdvisoryTips')}</Text>}
      {tips.map((tip, index) => <StatusCard key={index} title={tip.trim()} icon="info" />)}
      <View style={styles.card}>
        <SectionTitle>{suitability.assessment}</SectionTitle>
        <Text style={styles.copy}>{t('weatherHeatDays')} {suitability.heat_days_35c_or_more}</Text>
        <Text style={styles.copy}>{t('weatherColdNights')} {suitability.cold_nights_below_5c}</Text>
        <Text style={styles.copy}>{suitability.note}</Text>
      </View>
      {(soil_context.soil_moisture_percent !== null || soil_context.soil_ph !== null) && (
        <View style={styles.card}>
          <SectionTitle>{t('weatherAdvisorySoilContext')}</SectionTitle>
          {soil_context.soil_moisture_percent !== null && (
            <Text style={styles.copy}>{t('weatherAdvisoryMoisture')} {soil_context.soil_moisture_percent}%</Text>
          )}
          {soil_context.soil_ph !== null && <Text style={styles.copy}>{t('weatherAdvisoryPh')} {soil_context.soil_ph}</Text>}
          <Text style={styles.copy}>{soil_context.note}</Text>
        </View>
      )}
      <Text style={styles.copy}>{risk_note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  card: { ...surface, padding: space.md, gap: space.sm },
  copy: { ...type.small, color: colors.muted, lineHeight: 21 },
});
