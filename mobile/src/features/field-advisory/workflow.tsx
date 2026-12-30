import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { apiErrorMessage } from '@/api/error-message';
import { npkUnit } from '@/api/field-advisory';
import type { RequestOptions } from '@/api/client';
import { ChoiceField } from '@/components/choice-field';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, PageHeading, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, touchTarget, type } from '@/constants/theme';
import { cropDisplayName, cropIdentifiers } from '@/i18n/crop-names';
import type { TranslationKey } from '@/i18n/en';
import { useLanguage } from '@/i18n/language';

import { validateFieldInput } from './form';
import type { Field, FieldInput, FieldValues } from './form';
import { createFieldSubmission } from './submission';
import type { Submission } from './submission';
import { isCurrentWeatherImport } from './weather-context';
import type { WeatherOffer } from './weather-context';

const weatherIssues = { missing: 'fieldWeatherMissing', stale: 'fieldWeatherStale', unusable: 'fieldWeatherUnavailable' } as const;

export function FieldWorkflow<Key extends string, Result>({ title, intro, fields, soil = false, weather, send, renderResult }: {
  title: TranslationKey;
  intro: TranslationKey;
  fields: readonly Field<Key>[];
  soil?: boolean;
  weather?: { offer: WeatherOffer; temperature: Key; humidity: Key };
  send: (input: FieldInput<Key>, options?: RequestOptions) => Promise<Result>;
  renderResult: (input: FieldInput<Key>, result: Result) => ReactNode;
}) {
  const { t, language } = useLanguage();
  const [values, setValues] = useState<FieldValues<Key>>({});
  const [crop, setCrop] = useState('');
  const [unit, setUnit] = useState('');
  const [open, setOpen] = useState<'crop' | 'unit' | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  const [weatherIssue, setWeatherIssue] = useState(false);
  const [submission, setSubmission] = useState<Submission<FieldInput<Key>, Result>>({ state: 'idle' });
  const [request] = useState(() => createFieldSubmission(send));
  const [clock, setClock] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputs = useRef<Partial<Record<Key, ComponentRef<typeof TextInput> | null>>>({});
  const waiting = request.retryAt() > clock;
  const loading = submission.state === 'loading';
  const validation = validateFieldInput(fields, values, crop, unit);
  const errors = showErrors && !validation.valid ? validation : null;
  const serverError = submission.state === 'error' ? apiErrorMessage(submission.failure) : null;
  const importExpired = !!(imported && weather && (weather.offer.state !== 'fresh' || weather.offer.key !== imported));

  useFocusEffect(useCallback(() => () => {
    if (request.cancel()) setSubmission({ state: 'cancelled' });
  }, [request]));

  useEffect(() => {
    const remaining = request.retryAt() - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setClock(Date.now()), Math.min(remaining, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [clock, request, submission]);

  useEffect(() => {
    if (submission.state === 'success') scroll.current?.scrollTo({ y: 0, animated: true });
  }, [submission]);

  function clearResult() {
    if (submission.state !== 'idle') setSubmission({ state: 'idle' });
  }

  function submit() {
    if (imported && weather && !isCurrentWeatherImport(imported, weather.offer)) {
      setWeatherIssue(true);
      return;
    }
    setShowErrors(!validation.valid);
    if (!validation.valid) {
      if (validation.cropError || validation.unitError) {
        Keyboard.dismiss();
        scroll.current?.scrollTo({ y: 0, animated: true });
      } else {
        const first = fields.find(({ key }) => validation.errors[key]);
        if (first) inputs.current[first.key]?.focus();
      }
      return;
    }
    Keyboard.dismiss();
    setOpen(null);
    void request.submit(validation.input, setSubmission);
  }

  function resetOrCancel() {
    Keyboard.dismiss();
    if (request.cancel()) {
      setSubmission({ state: 'cancelled' });
      return;
    }
    setValues({});
    setCrop('');
    setUnit('');
    setOpen(null);
    setShowErrors(false);
    setImported(null);
    setWeatherIssue(false);
    clearResult();
  }

  function toggle(choice: 'crop' | 'unit') {
    Keyboard.dismiss();
    setOpen(open === choice ? null : choice);
  }

  function applyWeather(clear: boolean) {
    if (!weather) return;
    const { offer, temperature, humidity } = weather;
    if (clear) {
      setValues((previous) => ({ ...previous, [temperature]: '', [humidity]: '' }));
      setImported(null);
    } else if (offer.state === 'fresh' && isCurrentWeatherImport(offer.key, offer)) {
      setValues((previous) => ({ ...previous, [temperature]: String(offer.temperature), [humidity]: String(offer.humidity) }));
      setImported(offer.key);
    } else {
      setWeatherIssue(true);
      return;
    }
    setWeatherIssue(false);
    clearResult();
  }

  return (
    <Screen scrollRef={scroll}>
      <View style={styles.back}><ActionButton label={t('fieldBack')} onPress={() => {
        Keyboard.dismiss();
        if (router.canGoBack()) router.back();
        else router.replace('/crops');
      }} /></View>
      <PageHeading title={t(title)} description={t(intro)} />
      {submission.state === 'success' && renderResult(submission.input, submission.result)}
      <View style={styles.card}>
        <ChoiceField label={t('fieldCrop')} placeholder={t('fieldChoose')} value={crop} open={open === 'crop'}
          disabled={loading} onToggle={() => toggle('crop')}
          options={cropIdentifiers.map((value) => ({ value, label: cropDisplayName(value, language) }))}
          onSelect={(value) => { setCrop(value); setOpen(null); clearResult(); }} />
        {errors?.cropError && <Text accessibilityLiveRegion="polite" style={styles.error}>{t('fieldCropRequired')}</Text>}
        {soil && <>
          <Text style={styles.copy}>{t('fieldNpkHelp')}</Text>
          <Text style={styles.copy}>{t('fieldUnitHelp')}</Text>
          <ChoiceField label={t('fieldReportUnit')} placeholder={t('fieldChoose')} value={unit} open={open === 'unit'}
            disabled={loading} onToggle={() => toggle('unit')}
            options={[{ value: npkUnit, label: npkUnit }, { value: 'other', label: t('fieldOtherUnit') }]}
            onSelect={(value) => { setUnit(value); setOpen(null); clearResult(); }} />
          {(errors?.unitError || unit === 'other') && (
            <Text accessibilityLiveRegion="polite" style={styles.error}>{t('fieldUnitRequired')}</Text>
          )}
        </>}
        {weather && <View style={styles.weather}>
          <SectionTitle>{t('fieldWeather')}</SectionTitle>
          <Text style={styles.copy}>{t('fieldRainfallManual')}</Text>
          {weather.offer.state === 'fresh' ? <>
            <Text style={styles.label}>{weather.offer.place}</Text>
            <Text style={styles.copy}>{t('fieldWeatherEstimate')} · {weather.offer.observedAt.replace('T', ' ')}</Text>
            <Text style={styles.label}>{weather.offer.temperature} °C · {weather.offer.humidity}%</Text>
            <ActionButton label={t('fieldUseWeather')} disabled={loading} onPress={() => applyWeather(false)} />
          </> : <Text style={styles.copy}>{t(weatherIssues[weather.offer.state])}</Text>}
          <ActionButton label={t('fieldOpenWeather')} disabled={loading} onPress={() => router.navigate('/weather')} />
          {imported && <>
            <Text style={styles.copy}>{t('fieldWeatherApplied')}</Text>
            <ActionButton label={t('fieldClearWeather')} disabled={loading} onPress={() => applyWeather(true)} />
          </>}
          {(importExpired || weatherIssue) && <Text accessibilityLiveRegion="polite" style={styles.error}>{t('fieldWeatherExpired')}</Text>}
        </View>}
        <Text style={styles.copy}>{t('fieldNumberHelp')}</Text>
        {fields.map(({ key, label, unit: fieldUnit, range, min }) => {
          const name = fieldUnit ? `${t(label)} (${fieldUnit})` : t(label);
          const error = errors?.errors[key];
          const hint = t(error ?? range);
          const copied = !!(imported && weather && (key === weather.temperature || key === weather.humidity));
          return (
            <View key={key} style={styles.field}>
              <Text style={styles.label}>{name}</Text>
              <TextInput ref={(input) => { inputs.current[key] = input; }} value={values[key] ?? ''}
                accessibilityLabel={name} accessibilityHint={hint} keyboardType={min < 0 ? 'numeric' : 'decimal-pad'}
                editable={!loading && !copied} accessibilityState={{ disabled: loading || copied }} autoCorrect={false}
                style={[styles.input, copied && styles.copiedInput, error && styles.inputError]}
                onChangeText={(value) => { setValues((previous) => ({ ...previous, [key]: value })); clearResult(); }} />
              <Text accessibilityLiveRegion={error ? 'polite' : 'none'} style={error ? styles.error : styles.copy}>{hint}</Text>
            </View>
          );
        })}
        {soil && <Text style={styles.copy}>{t('fieldPhHelp')}</Text>}
        {errors && <Text accessibilityLiveRegion="polite" style={styles.error}>{t('cropFixInputs')}</Text>}
        {loading && <StatusCard icon={soil ? 'soil' : 'water'} title={t('fieldLoading')} tone="loading" />}
        {submission.state === 'cancelled' && <Text accessibilityLiveRegion="polite" style={styles.copy}>{t('fieldCancelled')}</Text>}
        {serverError && <StatusCard icon="alert" title={t('fieldFailed')} description={t(serverError)} tone="error" />}
        {waiting && <Text accessibilityLiveRegion="polite" style={styles.copy}>{t('apiRetryWait')}</Text>}
        {submission.state === 'idle' && !errors && <Text style={styles.copy}>{t('fieldEmpty')}</Text>}
        <View style={styles.actions}>
          <ActionButton label={t(loading ? 'cropCancel' : 'cropReset')} expand onPress={resetOrCancel} />
          <ActionButton label={t(serverError ? 'fieldRetry' : 'fieldSubmit')} primary expand disabled={loading || waiting}
            onPress={submit} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  card: { ...surface, padding: space.md, gap: space.md },
  weather: { backgroundColor: colors.sageTint, borderRadius: radius.control, padding: space.md, gap: space.sm },
  field: { gap: space.xs },
  label: { ...type.label, color: colors.ink },
  copy: { ...type.small, color: colors.muted, lineHeight: 21 },
  error: { ...type.small, color: colors.danger },
  input: { ...type.body, backgroundColor: colors.background, color: colors.ink, padding: space.sm,
    minHeight: touchTarget, borderRadius: radius.control, borderWidth: 1, borderColor: colors.outline },
  inputError: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  copiedInput: { backgroundColor: colors.sageTint },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
