import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Image, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import type { ScrollView } from 'react-native';

import { apiErrorMessage } from '@/api/error-message';
import { Screen } from '@/components/screen';
import { StatusCard } from '@/components/status-card';
import { ActionButton, FeatureRow, IconTile, PageHeading, SectionTitle } from '@/components/ui';
import { colors, radius, space, surface, type } from '@/constants/theme';
import type { LeafImage } from '@/features/disease-detection/leaf-image';
import { recoverLeafSelection, selectLeaf } from '@/features/disease-detection/pick-leaf';
import type { LeafSelection } from '@/features/disease-detection/pick-leaf';
import { DiseaseResult } from '@/features/disease-detection/result';
import { createDiseaseSubmission } from '@/features/disease-detection/submission';
import type { DiseaseSubmission } from '@/features/disease-detection/submission';
import type { TranslationKey } from '@/i18n/en';
import { useLanguage } from '@/i18n/language';

const pendingFeatures = [
  { label: 'segmentation', icon: 'focus' },
  { label: 'severity', icon: 'severity' },
  { label: 'gradCam', icon: 'heatmap' },
  { label: 'treatment', icon: 'treatment' },
] as const;

export default function ScanScreen() {
  const { t } = useLanguage();
  const [image, setImage] = useState<LeafImage | null>(null);
  const [readyUri, setReadyUri] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState<TranslationKey | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [submission, setSubmission] = useState<DiseaseSubmission>({ state: 'idle' });
  const [retryAt, setRetryAt] = useState(0);
  const [request] = useState(createDiseaseSubmission);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const pendingPicker = useRef<symbol | null>(null);
  const pickerOpened = useRef(false);

  const applySelection = useCallback((selection: LeafSelection) => {
    if (!selection) return;
    if ('error' in selection) {
      setSelectionError(selection.error);
      return;
    }
    request.cancel();
    setImage(selection.image);
    setSelectionError(null);
    setSubmission({ state: 'idle' });
  }, [request]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let mounted = true;
    recoverLeafSelection().then((selection) => {
      if (mounted && !pickerOpened.current) applySelection(selection);
    });
    return () => { mounted = false; };
  }, [applySelection]);

  useFocusEffect(useCallback(() => () => {
    if (pendingPicker.current) {
      pendingPicker.current = null;
      setChoosing(false);
    }
    if (request.cancel()) setSubmission({ state: 'cancelled' });
  }, [request]));

  useEffect(() => {
    if (!retryAt) return;
    let timer: ReturnType<typeof setTimeout>;
    function releaseWhenDue() {
      const remaining = retryAt - Date.now();
      if (remaining > 0) timer = setTimeout(releaseWhenDue, Math.min(remaining, 2_147_483_647));
      else setRetryAt(0);
    }
    releaseWhenDue();
    return () => clearTimeout(timer);
  }, [retryAt]);

  const loading = submission.state === 'loading';
  const completed = submission.state === 'success';
  const failure = submission.state === 'error' ? submission.failure : null;
  const failureMessage = failure?.kind === 'http' && (failure.status === 400 || failure.status === 422)
    ? 'scanUploadRejected' : failure ? apiErrorMessage(failure) : null;

  async function choose(source: 'camera' | 'gallery') {
    if (pendingPicker.current || loading) return;
    const picker = Symbol();
    pendingPicker.current = picker;
    pickerOpened.current = true;
    setChoosing(true);
    setSelectionError(null);
    const selected = await selectLeaf(source);
    if (pendingPicker.current !== picker) return;
    pendingPicker.current = null;
    setChoosing(false);
    applySelection(selected);
  }

  function clearImage() {
    request.cancel();
    setImage(null);
    setReadyUri(null);
    setSelectionError(null);
    setSubmission({ state: 'idle' });
  }

  return (
    <Screen scrollRef={scroll}>
      <PageHeading title={t('scanTitle')} description={t('scanIntro')} />
      <View style={styles.capture}>
        {image ? (
          <View style={styles.selected}>
            <Image key={image.uri} source={{ uri: image.uri }} style={styles.photo} resizeMode="contain" resizeMethod="resize"
              accessible accessibilityLabel={t('scanPreview')}
              onLoad={() => setReadyUri(image.uri)}
              onError={() => { clearImage(); setSelectionError('scanInvalidImage'); }} />
            <Text style={styles.body} numberOfLines={2}>{image.name} · {image.width} × {image.height}</Text>
          </View>
        ) : (
          <View style={styles.preview}>
            <IconTile icon="focus" />
            <Text style={styles.label}>{t('scanPreview')}</Text>
            <Text style={[styles.body, styles.center]}>{t('scanEmpty')}</Text>
          </View>
        )}
        <View style={styles.actions}>
          <ActionButton icon="scan" label={t('takePhoto')} disabled={choosing || loading} expand
            onPress={() => { void choose('camera'); }} />
          <ActionButton icon="image" label={t('chooseImage')} disabled={choosing || loading} expand
            onPress={() => { void choose('gallery'); }} />
        </View>
        <Text style={styles.body}>{t('imageGuide')}</Text>

        {selectionError && <StatusCard title={t('scanSelectionFailed')} description={t(selectionError)} icon="alert" tone="error" />}
        {selectionError === 'scanCameraSettings' && <ActionButton label={t('scanOpenSettings')}
          onPress={() => { void Linking.openSettings().catch(() => setSelectionError('scanPickerFailed')); }} />}

        {loading && <StatusCard title={t('scanAnalyzing')} description={t('scanColdLoad')} icon="focus" tone="loading" />}
        {submission.state === 'cancelled' && <StatusCard title={t('scanCancelled')} description={t('scanCancelNote')} icon="info" />}
        {failureMessage && <StatusCard title={t('scanAnalysisFailed')} description={t(failureMessage)} icon="alert" tone="error" />}
        {retryAt > 0 && <Text accessibilityLiveRegion="polite" style={styles.body}>{t('apiRetryWait')}</Text>}

        {image && !completed && (
          <View style={styles.actions}>
            <ActionButton label={t(loading ? 'cropCancel' : 'scanRemovePhoto')} expand disabled={choosing}
              onPress={loading ? () => { if (request.cancel()) setSubmission({ state: 'cancelled' }); } : clearImage} />
            <ActionButton label={t('scanAnalyze')} icon="focus" primary expand
              disabled={readyUri !== image.uri || choosing || loading || retryAt > 0}
              onPress={() => { void request.submit(image, (next) => {
                setSubmission(next);
                if (next.state === 'error') setRetryAt(next.retryAt);
              }); }} />
          </View>
        )}
      </View>

      {submission.state === 'success' && (
        <View style={styles.results}>
          <SectionTitle>{t('scanResults')}</SectionTitle>
          <DiseaseResult result={submission.result} />
          <ActionButton label={t('scanAnother')} primary disabled={choosing} onPress={() => {
            clearImage();
            scroll.current?.scrollTo({ y: 0, animated: true });
          }} />
        </View>
      )}
      <View style={styles.results}>
        <SectionTitle>{t('scanFutureFeatures')}</SectionTitle>
        {pendingFeatures.map(({ label, icon }) => (
          <FeatureRow key={label} title={t(label)} status={t('pending')} icon={icon} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  capture: { ...surface, padding: space.md, gap: space.md },
  preview: {
    ...surface, borderStyle: 'dashed', backgroundColor: colors.background,
    minHeight: 172, padding: space.md, alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  selected: { gap: space.xs },
  photo: { width: '100%', height: 244, backgroundColor: colors.background, borderRadius: radius.control },
  label: { ...type.label, color: colors.ink },
  body: { ...type.small, color: colors.muted, lineHeight: 21 },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  results: { gap: space.sm },
});
