import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/screen';
import { FeatureRow, PageHeading } from '@/components/ui';
import { isServiceId, serviceOrder, services } from '@/constants/services';
import { useLanguage } from '@/i18n/language';

export default function CropsScreen() {
  const { t } = useLanguage();
  const { service } = useLocalSearchParams<{ service?: string }>();
  const ordered = isServiceId(service)
    ? [service, ...serviceOrder.filter((id) => id !== service)]
    : serviceOrder;

  return (
    <Screen key={service} resetOnFocus>
      <PageHeading title={t('cropsTitle')} description={t('cropsIntro')} />
      {ordered.map((id) => {
        const { label, description, icon } = services[id];
        return (
          <FeatureRow
            key={id}
            icon={icon}
            title={t(label)}
            description={t(description)}
            status={id === 'crop' ? undefined : t('unavailable')}
            onPress={id === 'crop' ? () => router.navigate('/crop-recommendation') : undefined}
            highlighted={id === service}
          />
        );
      })}
      <FeatureRow
        icon="yield"
        title={t('yieldPrediction')}
        description={t('yieldPredictionBody')}
        status={t('pending')}
      />
    </Screen>
  );
}
