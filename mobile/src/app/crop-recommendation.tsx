import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { apiErrorMessage } from '@/api/error-message';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, PageHeading, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, touchTarget, type } from '@/constants/theme';
import { createCropSubmission, cropFieldOrder, cropFields, emptyCropValues, validateCropInput } from '@/features/crop-recommendation/form';
import type { CropSubmission, CropValues } from '@/features/crop-recommendation/form';
import { CropResult } from '@/features/crop-recommendation/result';
import { useLanguage } from '@/i18n/language';

const groups = [
  { title: 'cropSoilSection', fields: ['N', 'P', 'K', 'ph'] },
  { title: 'cropWeatherSection', fields: ['temperature', 'humidity', 'rainfall'] },
] as const;

export default function CropRecommendationScreen() {
  const { t } = useLanguage();
  const { width, fontScale } = useWindowDimensions();
  const [values, setValues] = useState(emptyCropValues);
  const [submission, setSubmission] = useState<CropSubmission>({ state: 'idle' });
  const [request] = useState(createCropSubmission);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputs = useRef<Partial<Record<keyof CropValues, ComponentRef<typeof TextInput> | null>>>({});
  const twoColumns = width >= 390 && fontScale <= 1.25;
  const loading = submission.state === 'loading';
  const validation = submission.state === 'invalid' ? validateCropInput(values) : null;
  const errors = validation && !validation.valid ? validation.errors : undefined;
  const serverError = submission.state === 'error' ? apiErrorMessage(submission.failure) : null;

  useFocusEffect(useCallback(() => () => {
    if (request.cancel()) setSubmission({ state: 'idle' });
  }, [request]));

  useEffect(() => {
    if (submission.state === 'success') scroll.current?.scrollTo({ y: 0, animated: true });
  }, [submission]);

  function updateSubmission(next: CropSubmission) {
    setSubmission(next);
    if (next.state === 'invalid') {
      const validated = validateCropInput(values);
      if (!validated.valid) {
        const firstInvalid = cropFieldOrder.find((field) => validated.errors[field]);
        if (firstInvalid) inputs.current[firstInvalid]?.focus();
      }
    } else if (next.state === 'loading') {
      Keyboard.dismiss();
    }
  }

  return (
    <Screen scrollRef={scroll}>
      <View style={styles.back}>
        <ActionButton label={t('cropBack')} onPress={() => {
          Keyboard.dismiss();
          if (router.canGoBack()) router.back();
          else router.replace('/crops');
        }} />
      </View>
      <PageHeading title={t('cropRecommendation')} description={t('cropFormIntro')} />

      {submission.state === 'success' && <CropResult input={submission.input} result={submission.result} />}

      <View style={styles.form}>
        <Text style={styles.note}>{t('cropUnitsNote')}</Text>
        {groups.map(({ title, fields }) => (
          <View key={title} style={styles.group}>
            <SectionTitle>{t(title)}</SectionTitle>
            <View style={styles.grid}>
              {fields.map((field) => {
                const definition = cropFields[field];
                const label = t(definition.label);
                const error = errors?.[field];
                const hint = t(error === 'required' ? 'cropRequired' : error === 'number' ? 'cropInvalidNumber' : definition.range);

                return (
                  <View key={field} style={[styles.field, twoColumns && styles.half]}>
                    <Text style={styles.label}>{label}</Text>
                    <TextInput
                      ref={(input) => { inputs.current[field] = input; }}
                      value={values[field]}
                      onChangeText={(value) => {
                        setValues((previous) => ({ ...previous, [field]: value }));
                        if (submission.state === 'error') setSubmission({ state: 'idle' });
                      }}
                      accessibilityLabel={label}
                      accessibilityHint={hint}
                      keyboardType="numeric"
                      autoCorrect={false}
                      editable={!loading}
                      style={[styles.input, error && styles.inputError, loading && styles.inputBusy]}
                    />
                    <Text accessibilityLiveRegion={error ? 'polite' : 'none'}
                      style={[styles.hint, error && styles.error]}>{hint}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        {errors && <Text accessibilityLiveRegion="polite" style={styles.error}>{t('cropFixInputs')}</Text>}
        {loading && <StatusCard icon="crops" title={t('cropLoading')} tone="loading" />}
        {serverError && <StatusCard icon="alert" title={t('cropRequestFailed')} description={t(serverError)} tone="error" />}

        <View style={styles.actions}>
          <ActionButton label={t(loading ? 'cropCancel' : 'cropReset')} expand onPress={() => {
            Keyboard.dismiss();
            if (loading) request.cancel();
            else setValues(emptyCropValues);
            setSubmission({ state: 'idle' });
          }} />
          <ActionButton label={t('cropSubmit')} expand primary disabled={loading}
            onPress={() => { void request.submit(values, updateSubmission); }} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start' },
  form: { ...surface, gap: space.lg, padding: space.md },
  note: { ...type.small, color: colors.muted, lineHeight: 21 },
  group: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md },
  field: { gap: space.xs, width: '100%' },
  half: { width: '48%' },
  label: { ...type.label, color: colors.ink },
  input: { ...type.body, color: colors.ink, backgroundColor: colors.background, minHeight: touchTarget, padding: space.sm,
    borderRadius: radius.control, borderWidth: 1, borderColor: colors.outline },
  inputError: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  inputBusy: { opacity: 0.75 },
  hint: { ...type.small, color: colors.muted },
  error: { ...type.small, color: colors.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
