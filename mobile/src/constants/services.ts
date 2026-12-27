import type { IconName } from '@/components/icon';
import type { TranslationKey } from '@/i18n/en';

type Service = {
  label: TranslationKey;
  description: TranslationKey;
  icon: IconName;
};

export const services = {
  soil: { label: 'soil', description: 'soilBody', icon: 'soil' },
  crop: { label: 'cropRecommendation', description: 'cropRecommendationBody', icon: 'crops' },
  season: { label: 'season', description: 'seasonBody', icon: 'season' },
  weather: { label: 'weatherAdvisory', description: 'weatherAdvisoryBody', icon: 'weather' },
  fertilizer: { label: 'fertilizer', description: 'fertilizerBody', icon: 'nutrients' },
  irrigation: { label: 'irrigation', description: 'irrigationBody', icon: 'water' },
  yield: { label: 'historicalYield', description: 'historicalYieldBody', icon: 'yield' },
} satisfies Record<string, Service>;

type ServiceId = keyof typeof services;

export const serviceOrder = ['soil', 'crop', 'season', 'weather', 'fertilizer', 'irrigation', 'yield'] as const;

export function isServiceId(value?: string): value is ServiceId {
  return typeof value === 'string' && Object.hasOwn(services, value);
}
