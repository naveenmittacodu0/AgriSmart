import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { StatusCard } from '@/components/status-card';
import { ActionButton, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, touchTarget, type } from '@/constants/theme';
import { cropDisplayName, cropIdentifiers } from '@/i18n/crop-names';
import type { TranslationKey } from '@/i18n/en';
import { useLanguage } from '@/i18n/language';

import { AdvisoryResult } from './advisory-result';
import { useWeather } from './provider';
import { advisoryContext, emptyAdvisoryFields } from './state';

const fields = [
  { id: 'moisture', label: 'weatherSoilMoisture' },
  { id: 'ph', label: 'weatherSoilPh' },
] as const;

const growthStages = [
  { value: 'Germination', label: 'weatherStageGermination' },
  { value: 'Seedling', label: 'weatherStageSeedling' },
  { value: 'Vegetative', label: 'weatherStageVegetative' },
  { value: 'Flowering', label: 'weatherStageFlowering' },
  { value: 'Fruit or grain development', label: 'weatherStageDevelopment' },
  { value: 'Maturity', label: 'weatherStageMaturity' },
] as const;

export function WeatherAdvisory() {
  const { t, language } = useLanguage();
  const { state, store, waiting } = useWeather();
  const [values, setValues] = useState(emptyAdvisoryFields);
  const [crop, setCrop] = useState('');
  const [open, setOpen] = useState<'crop' | 'stage' | null>(null);
  const [invalid, setInvalid] = useState(false);
  const pending = state.pending === 'advisory';
  const result = state.advisory;

  function submit() {
    const cropName = crop === 'other' ? values.crop : cropDisplayName(crop, 'en');
    const data = advisoryContext({ ...values, crop: cropName });
    setInvalid(!data);
    if (data) {
      Keyboard.dismiss();
      setOpen(null);
      void store.advise(data);
    }
  }

  return (
    <View style={styles.section}>
      <View style={styles.card}>
        <SectionTitle>{t('weatherAdvisoryTab')}</SectionTitle>
        <Text style={styles.copy}>{t('weatherAdvisoryForm')}</Text>
        <Text style={styles.copy}>{t('weatherAdvisoryEnglish')}</Text>
        <Selector label="weatherCropContext" value={crop} open={open === 'crop'} disabled={pending}
          onToggle={() => setOpen(open === 'crop' ? null : 'crop')}
          onSelect={(value) => { setCrop(value); setOpen(null); }}
          options={[...cropIdentifiers.map((value) => ({ value, label: cropDisplayName(value, language) })),
            { value: 'other', label: t('weatherOtherCrop') }]} />
        {crop === 'other' && (
          <TextInput accessibilityLabel={t('weatherOtherCrop')} placeholder={t('weatherOtherCrop')}
            placeholderTextColor={colors.muted} editable={!pending} maxLength={50} value={values.crop}
            onChangeText={(value) => setValues((previous) => ({ ...previous, crop: value }))} style={styles.input} />
        )}
        <Selector label="weatherGrowthStage" value={values.stage} open={open === 'stage'} disabled={pending}
          onToggle={() => setOpen(open === 'stage' ? null : 'stage')}
          onSelect={(value) => { setValues((previous) => ({ ...previous, stage: value })); setOpen(null); }}
          options={growthStages.map(({ value, label }) => ({ value, label: t(label) }))} />
        {fields.map(({ id, label }) => (
          <View key={id} style={styles.field}>
            <Text style={styles.label}>{t(label)}</Text>
            <TextInput value={values[id]} onChangeText={(value) => setValues((previous) => ({ ...previous, [id]: value }))}
              accessibilityLabel={t(label)} editable={!pending} maxLength={12} style={styles.input}
              keyboardType="decimal-pad" />
          </View>
        ))}
        {invalid && <StatusCard title={t('weatherAdvisoryInvalid')} icon="alert" tone="error" />}
        {state.advisoryIssue && <StatusCard title={t(state.advisoryIssue)} icon="alert" tone="error" />}
        {pending && <StatusCard title={t('weatherAdvisoryLoading')} icon="weather" tone="loading" />}
        <ActionButton label={t('weatherGetAdvisory')} primary disabled={!!state.pending || waiting} onPress={submit} />
      </View>
      {result && <AdvisoryResult result={result} t={t} />}
    </View>
  );
}

function Selector({ label, value, open, disabled, onToggle, onSelect, options }: {
  label: TranslationKey; value: string; open: boolean; disabled: boolean;
  onToggle: () => void; onSelect: (value: string) => void; options: { value: string; label: string }[];
}) {
  const { t } = useLanguage();
  const selected = options.find((option) => option.value === value)?.label ?? t('weatherNoSelection');
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{t(label)}</Text>
      <Pressable style={styles.input} accessibilityRole="button" accessibilityLabel={`${t(label)}, ${selected}`}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={onToggle}>
        <Text style={styles.label}>{selected} {open ? '▴' : '▾'}</Text>
      </Pressable>
      {open && (
        <View style={styles.options} accessibilityRole="radiogroup">
          {[{ value: '', label: t('weatherNoSelection') }, ...options].map((option) => (
            <Pressable key={option.value} style={[styles.input, option.value === value && styles.selected]}
              accessibilityRole="radio" accessibilityState={{ checked: option.value === value }}
              onPress={() => onSelect(option.value)}>
              <Text style={styles.label}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  card: { ...surface, padding: space.md, gap: space.sm },
  field: { gap: space.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  selected: { backgroundColor: colors.sageTint, borderColor: colors.forest },
  label: { ...type.label, color: colors.ink },
  copy: { ...type.small, color: colors.muted, lineHeight: 21 },
  input: { ...type.body, color: colors.ink, backgroundColor: colors.background, minHeight: touchTarget, padding: space.sm,
    borderRadius: radius.control, borderWidth: 1, borderColor: colors.outline },
});
