import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { WeatherResponse } from '@/api/weather';
import { FeatureRow, IconTile, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, type } from '@/constants/theme';
import type { TranslationKey } from '@/i18n/en';
import { useLanguage } from '@/i18n/language';

import { useWeather } from './provider';
import { isApproximateLocation, locationLabel } from './state';

const conditions = {
  weatherClear: [0], weatherPartlyCloudy: [1, 2], weatherOvercast: [3], weatherFog: [45, 48],
  weatherDrizzle: [51, 53, 55, 56, 57], weatherRain: [61, 63, 65, 66, 67],
  weatherSnow: [71, 73, 75, 77, 85, 86], weatherShowers: [80, 81, 82], weatherThunder: [95, 96, 99],
} satisfies Partial<Record<TranslationKey, number[]>>;

function condition(code?: number | null): TranslationKey {
  for (const [key, codes] of Object.entries(conditions)) {
    if (typeof code === 'number' && codes.includes(code)) return key as keyof typeof conditions;
  }
  return 'weatherUnknownCondition';
}

function measure(value: number, unit: string, language: string) {
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value)} ${unit}`;
}

export function WeatherSummary() {
  const { t, language } = useLanguage();
  const { state, status } = useWeather();
  const weather = state.snapshot?.forecast;
  let description = state.location ? locationLabel(state.location) || t('weatherApproximatePlace') : '';
  if (state.location?.name && isApproximateLocation(state.location)) description += ` · ${t('weatherApproximatePlace')}`;
  if (weather) {
    const temp = weather.current.temperature_2m;
    if (temp != null) description += ` · ${measure(temp, weather.units.current.temperature_2m ?? '°C', language)}`;
    if (weather.current.weather_code != null) description += ` · ${t(condition(weather.current.weather_code))}`;
  }
  const update = state.pending === 'weather' ? 'weatherUpdating' : status ?? state.weatherIssue
    ?? (state.location ? 'weatherNoCache' : 'weatherChooseLocation');
  return <FeatureRow icon="weather" title={t('weather')} description={description || undefined} status={t(update)}
    onPress={() => router.navigate('/weather')} />;
}

type Metric = { label: TranslationKey; value: number | null | undefined; unit: string };

function Metrics({ values }: { values: Metric[] }) {
  const { t, language } = useLanguage();
  return (
    <View style={styles.metrics}>
      {values.map(({ label, value, unit }) => value != null && (
        <View key={label} style={styles.metric}>
          <Text style={styles.caption}>{t(label)}</Text>
          <Text style={styles.value}>{measure(value, unit, language)}</Text>
        </View>
      ))}
    </View>
  );
}

export function Forecast({ weather, receivedAt, status }: { weather: WeatherResponse; receivedAt: number; status: TranslationKey }) {
  const { t, language } = useLanguage();
  const { current, hourly, daily, units } = weather;
  const currentHour = current.time?.slice(0, 13);
  const hourIndex = currentHour ? hourly.time.findIndex((time) => time.slice(0, 13) === currentHour) : -1;
  const time = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' });
  const locationTime = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const date = new Intl.DateTimeFormat(language, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

  return (
    <View style={styles.section}>
      <View style={styles.hero}>
        <View style={styles.headline}>
          <IconTile icon="weather" />
          <View style={styles.heroCopy}>
            <Text style={styles.caption}>{t('weatherCurrentModeled')}</Text>
            <Text accessibilityRole="header" style={styles.temperature}>{current.temperature_2m != null
              ? measure(current.temperature_2m, units.current.temperature_2m ?? '°C', language) : t('weatherUnknownCondition')}</Text>
            {current.weather_code != null && <Text style={styles.value}>{t(condition(current.weather_code))}</Text>}
          </View>
        </View>
        <Metrics values={[
          { label: 'weatherHumidity', value: current.relative_humidity_2m, unit: units.current.relative_humidity_2m ?? '%' },
          { label: 'weatherPrecipitation', value: current.precipitation, unit: units.current.precipitation ?? 'mm' },
          { label: 'weatherWind', value: current.wind_speed_10m, unit: units.current.wind_speed_10m ?? 'km/h' },
          { label: 'weatherHourlyRainChance', value: hourly.precipitation_probability?.[hourIndex], unit: units.hourly.precipitation_probability ?? '%' },
        ]} />
        {current.time && <Text style={styles.caption}>{t('weatherValidAt')} {locationTime.format(new Date(`${current.time}Z`))}
          {weather.timezone ? ` (${weather.timezone})` : ''}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.value}>{t(status)}</Text>
        <Text style={styles.caption}>{t('weatherDataTimestamp')} {time.format(new Date(weather.updated_at))}</Text>
        <Text style={styles.caption}>{t('weatherLastSuccess')} {time.format(receivedAt)}</Text>
        <Text style={styles.caption}>{t('weatherDataSource')}</Text>
      </View>

      <SectionTitle>{t('weatherDailyForecast')}</SectionTitle>
      {daily.time.length === 0 && <Text style={styles.caption}>{t('weatherNoDailyForecast')}</Text>}
      {daily.time.map((day, index) => (
        <View key={`${day}-${index}`} style={styles.card}>
          <Text style={styles.value}>{date.format(new Date(`${day}T12:00:00Z`))}</Text>
          {daily.weather_code?.[index] != null && <Text style={styles.caption}>{t(condition(daily.weather_code[index]))}</Text>}
          <Metrics values={[
            { label: 'weatherHigh', value: daily.temperature_2m_max[index], unit: units.daily.temperature_2m_max ?? '°C' },
            { label: 'weatherLow', value: daily.temperature_2m_min[index], unit: units.daily.temperature_2m_min ?? '°C' },
            { label: 'weatherRainChance', value: daily.precipitation_probability_max?.[index], unit: units.daily.precipitation_probability_max ?? '%' },
            { label: 'weatherPrecipitation', value: daily.precipitation_sum?.[index], unit: units.daily.precipitation_sum ?? 'mm' },
            { label: 'weatherWindMax', value: daily.wind_speed_10m_max?.[index], unit: units.daily.wind_speed_10m_max ?? 'km/h' },
          ]} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  hero: { ...surface, backgroundColor: colors.sageTint, borderColor: colors.sage, padding: space.md, gap: space.md },
  headline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heroCopy: { flex: 1, gap: space.xs },
  temperature: { ...type.display, color: colors.deepForest },
  caption: { ...type.small, color: colors.muted, lineHeight: 21 },
  value: { ...type.label, color: colors.ink },
  card: { ...surface, padding: space.md, gap: space.xs },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  metric: { flexGrow: 1, flexBasis: 115, padding: space.sm, borderRadius: radius.control, backgroundColor: colors.background, gap: space.xs },
});
