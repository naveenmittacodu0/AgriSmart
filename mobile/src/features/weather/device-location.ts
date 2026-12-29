import * as Location from 'expo-location';

import { validCoordinates } from '@/api/weather';
import type { Coordinates } from '@/api/weather';
import type { TranslationKey } from '@/i18n/en';

type Detection = { coordinates: Coordinates } | { issue: TranslationKey } | null;

export async function detectLocation(signal: AbortSignal): Promise<Detection> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (signal.aborted) return null;
    if (!permission.granted) return { issue: 'weatherLocationDenied' };
    const enabled = await Location.hasServicesEnabledAsync();
    if (signal.aborted) return null;
    if (!enabled) return { issue: 'weatherLocationDisabled' };

    return await new Promise<Detection>((resolve) => {
      let finished = false;
      let subscription: Location.LocationSubscription | undefined;
      const timer = setTimeout(() => finish({ issue: 'weatherLocationTimeout' }), 12_000);
      const cancel = () => finish(null);
      signal.addEventListener('abort', cancel);

      function finish(result: Detection) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        subscription?.remove();
        resolve(result);
      }

      void Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false },
        ({ coords }) => {
          if (!validCoordinates(coords)) {
            finish({ issue: 'weatherLocationFailed' });
            return;
          }
          // Share only the rounded fix used to look up a nearby place.
          finish({ coordinates: { latitude: Number(coords.latitude.toFixed(3)),
            longitude: Number(coords.longitude.toFixed(3)) } });
        }, () => finish({ issue: 'weatherLocationFailed' })).then((watch) => {
        if (finished) watch.remove();
        else subscription = watch;
      }, () => finish({ issue: 'weatherLocationFailed' }));
    });
  } catch {
    return signal.aborted ? null : { issue: 'weatherLocationFailed' };
  }
}
