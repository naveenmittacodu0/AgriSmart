import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, PageHeading, SectionTitle } from '@/components/ui';
import { colors, space, surface, type } from '@/constants/theme';
import { WeatherAdvisory } from '@/features/weather/advisory';
import { Forecast } from '@/features/weather/forecast';
import { LocationPicker } from '@/features/weather/location-picker';
import { useWeather } from '@/features/weather/provider';
import { isApproximateLocation, locationLabel } from '@/features/weather/state';
import { useLanguage } from '@/i18n/language';

export default function WeatherScreen() {
  const { t } = useLanguage();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { store, state, status, waiting } = useWeather();
  const [changing, setChanging] = useState(false);
  const [tab, setTab] = useState<'forecast' | 'advisory'>(section === 'advisory' ? 'advisory' : 'forecast');
  const { location, snapshot } = state;

  return (
    <Screen>
      <View style={styles.back}>
        <ActionButton label={t('cropBack')} onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }} />
      </View>
      <PageHeading title={t('weatherAdvisory')} description={t('weatherScreenIntro')} />

      {!state.ready && <StatusCard icon="weather" tone="loading" title={t('weatherLoadingLocation')} />}
      {state.storageIssue && <StatusCard icon="alert" tone="warning" title={t('weatherStorageIssue')} />}
      {location && (
        <View style={styles.card}>
          <SectionTitle>{locationLabel(location) || t('weatherApproximatePlace')}</SectionTitle>
          {location.name && isApproximateLocation(location) && <Text style={styles.copy}>{t('weatherApproximatePlace')}</Text>}
          {location.source === 'coordinates' && <Text style={styles.copy}>{location.latitude}, {location.longitude}</Text>}
          {location.source === 'OpenStreetMap' && <Text style={styles.copy}>© OpenStreetMap contributors</Text>}
          <View style={styles.actions}>
            <ActionButton label={t(changing ? 'weatherHideLocation' : 'weatherChangeLocation')} expand onPress={() => setChanging(!changing)} />
            <ActionButton label={t('weatherRefresh')} primary expand disabled={!!state.pending || waiting}
              onPress={() => { void store.refresh(); }} />
          </View>
        </View>
      )}

      {state.ready && (!location || changing) && <LocationPicker onConfirm={() => setChanging(false)} />}

      {state.pending === 'weather' && <StatusCard icon="weather" tone="loading" title={t('weatherUpdating')} />}
      {waiting && <StatusCard icon="info" tone="warning" title={t('apiRetryWait')} />}
      {location && (
        <>
          <View style={styles.actions}>
            <ActionButton label={t('weatherForecastTab')} primary={tab === 'forecast'} expand onPress={() => setTab('forecast')} />
            <ActionButton label={t('weatherAdvisoryTab')} primary={tab === 'advisory'} expand onPress={() => setTab('advisory')} />
          </View>
          {tab === 'forecast' && (
            <>
              {state.weatherIssue && <StatusCard icon="alert" tone="error" title={t(state.weatherIssue)} />}
              {snapshot && status && <Forecast weather={snapshot.forecast} receivedAt={snapshot.receivedAt} status={status} />}
              {!snapshot && state.pending !== 'weather' && <Text style={styles.copy}>{t('weatherNoCache')}</Text>}
            </>
          )}
          <View style={tab === 'forecast' && styles.hidden}>
            <WeatherAdvisory key={`${location.latitude},${location.longitude}`} />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  card: { ...surface, padding: space.md, gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  copy: { ...type.small, color: colors.muted, lineHeight: 21 },
  hidden: { display: 'none' },
});
