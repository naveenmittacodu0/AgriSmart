import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import type { WeatherLocation } from '@/api/weather';
import { StatusCard } from '@/components/status-card';
import { ActionButton, FeatureRow, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, touchTarget, type } from '@/constants/theme';
import type { TranslationKey } from '@/i18n/en';
import { useLanguage } from '@/i18n/language';

import { detectLocation } from './device-location';
import { useWeather } from './provider';
import { isApproximateLocation, locationLabel } from './state';

type Search = { query: string; state: 'loading' } | { query: string; state: 'results'; places: WeatherLocation[] }
  | { query: string; state: 'failed'; issue: TranslationKey };

export function LocationPicker({ onConfirm }: { onConfirm: () => void }) {
  const { t } = useLanguage();
  const { store, state, waiting } = useWeather();
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState<Search | null>(null);
  const [finding, setFinding] = useState(false);
  const preview = state.locationPreview;
  const [gpsIssue, setGpsIssue] = useState<TranslationKey | null>(null);
  const gps = useRef<AbortController | null>(null);
  const completedSearch = useRef<{ query: string; attempt: number } | null>(null);
  const normalized = query.trim().toLowerCase();
  const matchingSearch = search?.query === normalized && normalized.length >= 2 ? search : null;

  useFocusEffect(useCallback(() => {
    if (normalized.length < 2 || (completedSearch.current?.query === normalized && completedSearch.current.attempt === attempt)) return;
    let focused = true;
    const timer = setTimeout(() => {
      setSearch({ query: normalized, state: 'loading' });
      void store.search(normalized).then((result) => {
        if (focused && result.state !== 'cancelled') {
          completedSearch.current = { query: normalized, attempt };
          setSearch({ query: normalized, ...result });
        }
      });
    }, 450);

    return () => {
      focused = false;
      clearTimeout(timer);
      store.cancelSearch();
    };
  }, [normalized, attempt, store]));

  useFocusEffect(useCallback(() => () => {
    gps.current?.abort();
    gps.current = null;
    setFinding(false);
    store.previewLocation(null);
  }, [store]));

  function stopDetection() {
    gps.current?.abort();
    gps.current = null;
    setFinding(false);
    setGpsIssue(null);
  }

  function previewSearchResult(location: WeatherLocation) {
    Keyboard.dismiss();
    stopDetection();
    store.previewLocation(location);
  }

  async function findDeviceLocation() {
    if (gps.current) return;
    Keyboard.dismiss();
    const controller = new AbortController();
    gps.current = controller;
    setFinding(true);
    store.previewLocation(null);
    setGpsIssue(null);
    const detected = await detectLocation(controller.signal);
    const resolved = detected && 'coordinates' in detected
      ? await store.resolveDevicePlace(detected.coordinates, controller.signal) : null;
    if (gps.current !== controller) return;
    gps.current = null;
    setFinding(false);
    if (resolved) {
      store.previewLocation(resolved.place);
      setGpsIssue(resolved.issue ?? null);
    } else if (detected && 'issue' in detected) setGpsIssue(detected.issue);
  }

  return (
    <View style={styles.card}>
      <SectionTitle>{t('weatherChooseLocation')}</SectionTitle>
      <Text style={styles.copy}>{t('weatherSearchHint')}</Text>
      <TextInput style={styles.input} value={query} onChangeText={(value) => {
        stopDetection();
        store.previewLocation(null);
        setQuery(value);
      }} maxLength={100}
        accessibilityLabel={t('weatherSearchPlaces')} placeholder={t('weatherSearchPlaces')}
        placeholderTextColor={colors.muted} autoCorrect={false} autoCapitalize="words" returnKeyType="search" />

      {!preview && matchingSearch?.state === 'loading' && <StatusCard icon="weather" tone="loading" title={t('weatherSearching')} />}
      {!preview && matchingSearch?.state === 'failed' && (
        <>
          <StatusCard icon="alert" tone="error" title={t(matchingSearch.issue)} />
          <ActionButton label={t('weatherRetrySearch')} disabled={waiting} onPress={() => setAttempt((value) => value + 1)} />
        </>
      )}
      {!preview && matchingSearch?.state === 'results' && (matchingSearch.places.length === 0
        ? <Text style={styles.copy} accessibilityLiveRegion="polite">{t('weatherNoPlaces')}</Text>
        : matchingSearch.places.map((place, index) => {
          const region = [place.admin1, place.country].filter(Boolean).join(', ');
          const ambiguous = matchingSearch.places.some((other, otherIndex) => otherIndex !== index
            && other.name === place.name && other.admin1 === place.admin1 && other.country === place.country);
          const coordinates = ambiguous || !region ? `${place.latitude}, ${place.longitude}` : '';
          return <FeatureRow key={`${place.latitude},${place.longitude},${index}`} title={place.name ?? t('weatherApproximatePlace')}
            description={[region, coordinates].filter(Boolean).join(' · ')}
            onPress={() => previewSearchResult(place)} />;
        }))}

      {gpsIssue && <StatusCard icon="alert" tone="warning" title={t(gpsIssue)} />}
      {preview && (
        <View style={styles.preview}>
          <StatusCard icon="weather" title={t(isApproximateLocation(preview) ? 'weatherApproximatePlace' : 'weatherReviewPlace')}
            description={locationLabel(preview) || `${preview.latitude}, ${preview.longitude}`} />
          {preview.source === 'OpenStreetMap' && <Text style={styles.copy}>© OpenStreetMap contributors</Text>}
          <Text style={styles.copy}>{t('weatherReviewLocationHint')}</Text>
          <ActionButton label={t('weatherUseThisLocation')} primary onPress={() => {
            void store.confirmLocation();
            onConfirm();
          }} />
          <ActionButton label={t('weatherChangeLocation')} onPress={() => {
            store.previewLocation(null);
            setGpsIssue(null);
          }} />
        </View>
      )}
      {!preview && (
        <>
          <ActionButton label={t(finding ? 'weatherFindingLocation' : 'weatherUseDeviceLocation')} disabled={finding}
            onPress={() => { void findDeviceLocation(); }} />
          <Text style={styles.copy}>{t('weatherLocationLookupDisclosure')}</Text>
        </>
      )}
      {state.location && <ActionButton label={t('weatherClearLocation')} onPress={() => {
        stopDetection();
        setQuery('');
        store.select(null);
      }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surface, padding: space.md, gap: space.sm },
  preview: { gap: space.sm },
  copy: { ...type.small, color: colors.muted, lineHeight: 21 },
  input: { backgroundColor: colors.background, color: colors.ink, ...type.body, borderRadius: radius.control,
    borderWidth: 1, borderColor: colors.outline, minHeight: touchTarget, padding: space.sm },
});
