import { ApiError } from '../../api/client.ts';
import { apiErrorMessage } from '../../api/error-message.ts';
import { fetchWeather, fetchWeatherAdvisory, isWeatherLocation, isWeatherResponse, reverseWeatherLocation, searchWeatherLocations } from '../../api/weather.ts';
import type { AdvisoryInput, AdvisoryResponse, Coordinates, WeatherLocation, WeatherResponse } from '../../api/weather.ts';
import type { TranslationKey } from '../../i18n/en';

export const weatherStorageKey = '@agrismart/weather-v1';
export const forecastTtlMs = 15 * 60_000;
export type WeatherSnapshot = { forecast: WeatherResponse; receivedAt: number; fromDevice: boolean };
type WeatherState = {
  ready: boolean;
  location: WeatherLocation | null;
  locationPreview: WeatherLocation | null;
  snapshot: WeatherSnapshot | null;
  pending: 'weather' | 'advisory' | null;
  weatherIssue: TranslationKey | null;
  advisoryIssue: TranslationKey | null;
  advisory: AdvisoryResponse | null;
  retryAt: number;
  checkedAt: number;
  storageIssue: boolean;
};

type Storage = { getItem: (key: string) => Promise<string | null>; setItem: (key: string, value: string) => Promise<void> };
type Services = { forecast: typeof fetchWeather; advisory: typeof fetchWeatherAdvisory; search: typeof searchWeatherLocations };
type SearchResult =
  | { state: 'results'; places: WeatherLocation[] }
  | { state: 'failed'; issue: TranslationKey }
  | { state: 'cancelled' };

export function locationLabel(location: WeatherLocation) {
  const parts = [location.name, location.village, location.locality, location.town, location.city,
    location.district, location.state ?? location.admin1, location.country];
  const unique = new Map<string, string>();
  for (const part of parts) {
    const label = part?.trim();
    if (label && !unique.has(label.toLowerCase())) unique.set(label.toLowerCase(), label);
  }
  return [...unique.values()].join(', ');
}

export function isApproximateLocation(location: WeatherLocation) {
  return location.source !== 'Open-Meteo';
}

export function hasReadings({ current, daily }: WeatherResponse) {
  return [current.temperature_2m, current.relative_humidity_2m, current.precipitation, current.wind_speed_10m,
    current.weather_code, ...daily.temperature_2m_max, ...daily.temperature_2m_min,
    ...(daily.precipitation_probability_max ?? []), ...(daily.precipitation_sum ?? [])].some((value) => value != null);
}

export function readSavedWeather(raw: string | null): Pick<WeatherState, 'location' | 'snapshot'> {
  try {
    const stored = raw ? JSON.parse(raw) : null;
    if (isWeatherLocation(stored?.location)) {
      const { forecast, receivedAt } = stored.snapshot ?? {};
      const snapshot = isWeatherResponse(forecast) && hasReadings(forecast)
        && Number.isSafeInteger(receivedAt) && receivedAt > 0 && Number.isFinite(new Date(receivedAt).getTime())
        ? { forecast, receivedAt, fromDevice: true } : null;
      return { location: stored.location, snapshot };
    }
  } catch {
    // A damaged local entry must not prevent a new location selection.
  }
  return { location: null, snapshot: null };
}

export function weatherStatus(snapshot: WeatherSnapshot, hasError: boolean, now: number): TranslationKey {
  if (snapshot.fromDevice) return 'weatherDeviceCache';
  if (snapshot.forecast.cache === 'stale' || now - Date.parse(snapshot.forecast.updated_at) >= forecastTtlMs || hasError) {
    return 'weatherOlderData';
  }
  return snapshot.forecast.cache === 'fresh' ? 'weatherServerCache' : 'weatherProviderData';
}

const services: Services = { forecast: fetchWeather, advisory: fetchWeatherAdvisory, search: searchWeatherLocations };

export function createWeatherStore(storage: Storage, isOffline: () => Promise<boolean>, endpoints = services) {
  let state: WeatherState = {
    ready: false, location: null, locationPreview: null, snapshot: null, pending: null, weatherIssue: null,
    advisoryIssue: null, advisory: null, retryAt: 0, checkedAt: 0, storageIssue: false,
  };
  let restoreTask: Promise<void> | null = null;
  let saving = Promise.resolve();
  let active: AbortController | null = null;
  let searching: { key: string; controller: AbortController; task: Promise<SearchResult> } | null = null;
  const listeners = new Set<() => void>();

  function update(patch: Partial<WeatherState>) {
    state = { ...state, ...patch, checkedAt: Date.now() };
    listeners.forEach((listener) => listener());
  }

  function persist() {
    const { location, snapshot } = state;
    const saved = JSON.stringify({ location, snapshot: snapshot && { forecast: snapshot.forecast, receivedAt: snapshot.receivedAt } });
    saving = saving.then(() => storage.setItem(weatherStorageKey, saved)).then(
      () => { if (state.storageIssue) update({ storageIssue: false }); },
      () => update({ storageIssue: true }),
    );
  }

  async function issueFor(error: unknown): Promise<TranslationKey> {
    const failure = error instanceof ApiError ? error.failure : null;
    if (failure?.kind === 'http') {
      if (failure.retryAfterMs && failure.retryAfterMs > 0) {
        update({ retryAt: Math.max(state.retryAt, Math.min(Number.MAX_SAFE_INTEGER, Date.now() + failure.retryAfterMs)) });
      }
      if (failure.status === 429) return 'weatherRateLimited';
      if (failure.status === 502) return 'weatherProviderError';
    }
    if (!failure || failure.kind === 'network') {
      return await isOffline().catch(() => false) ? 'weatherOffline' : 'weatherBackendError';
    }
    return apiErrorMessage(failure) ?? 'weatherBackendError';
  }

  async function requestWeather(context?: Omit<AdvisoryInput, 'latitude' | 'longitude' | 'location_label'>) {
    const { location } = state;
    if (!location || active || state.retryAt > Date.now()) return;
    const controller = new AbortController();
    active = controller;
    const options = { signal: controller.signal };
    update(context ? { pending: 'advisory', advisoryIssue: null, advisory: null }
      : { pending: 'weather', weatherIssue: null });

    try {
      const advisory = context ? await endpoints.advisory({
        latitude: location.latitude, longitude: location.longitude,
        location_label: locationLabel(location).slice(0, 160) || undefined, ...context,
      }, options) : null;
      const forecast = advisory?.weather ?? await endpoints.forecast(location, options);
      if (active !== controller) return;
      if (!hasReadings(forecast)) {
        update(context ? { advisoryIssue: 'weatherNoReadings' } : { weatherIssue: 'weatherNoReadings' });
        return;
      }
      update({ snapshot: { forecast, receivedAt: Date.now(), fromDevice: false },
        ...(advisory ? { advisory } : {}), weatherIssue: null });
      persist();
    } catch (error) {
      if (active !== controller || controller.signal.aborted) return;
      const issue = await issueFor(error);
      if (active === controller) update(context ? { advisoryIssue: issue } : { weatherIssue: issue });
    } finally {
      if (active === controller) {
        active = null;
        update({ pending: null });
      }
    }
  }

  function cancelSearch() {
    const previous = searching;
    searching = null;
    previous?.controller.abort();
  }

  function select(location: WeatherLocation | null) {
    if (!state.ready || (location && !isWeatherLocation(location))) return;
    cancelSearch();
    const current = state.location;
    if (location && current && location.latitude === current.latitude && location.longitude === current.longitude
      && location.source === current.source && locationLabel(location) === locationLabel(current)) {
      update({ locationPreview: null });
      return;
    }
    active?.abort();
    active = null;
    update({ location, locationPreview: null, snapshot: null, pending: null, weatherIssue: null, advisory: null, advisoryIssue: null });
    persist();
    if (location) return requestWeather();
  }

  async function runSearch(query: string, controller: AbortController): Promise<SearchResult> {
    try {
      const places = await endpoints.search(query, { signal: controller.signal });
      return controller.signal.aborted ? { state: 'cancelled' } : { state: 'results', places };
    } catch (error) {
      if (controller.signal.aborted) return { state: 'cancelled' };
      const issue = await issueFor(error);
      return controller.signal.aborted ? { state: 'cancelled' } : { state: 'failed', issue };
    } finally {
      if (searching?.controller === controller) searching = null;
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => state,
    updateClock: () => update({}),
    restore() {
      restoreTask ??= storage.getItem(weatherStorageKey).then(async (raw) => {
        const saved = readSavedWeather(raw);
        update({ ready: true, ...saved });
        if (saved.location && !saved.snapshot) await requestWeather();
      }, () => update({ ready: true, storageIssue: true }));
      return restoreTask;
    },
    search(query: string): Promise<SearchResult> {
      const normalized = query.trim();
      const key = normalized.toLowerCase();
      if (normalized.length < 2 || normalized.length > 100) return Promise.resolve({ state: 'results', places: [] });
      if (searching?.key === key) return searching.task;
      cancelSearch();
      if (state.retryAt > Date.now()) return Promise.resolve({ state: 'failed', issue: 'apiRetryWait' });

      const controller = new AbortController();
      const task = runSearch(normalized, controller);
      searching = { key, controller, task };
      return task;
    },
    cancelSearch,
    async resolveDevicePlace(coords: Coordinates, signal: AbortSignal): Promise<{
      place: WeatherLocation; issue?: TranslationKey;
    } | null> {
      const fallback: WeatherLocation = { ...coords, name: null, source: 'coordinates' };
      if (signal.aborted) return null;
      if (state.retryAt > Date.now()) return { place: fallback, issue: 'apiRetryWait' };
      try {
        const { lookup_status, ...place } = await reverseWeatherLocation(coords, { signal });
        if (signal.aborted) return null;
        if (place.source === 'OpenStreetMap') return { place: { ...place, ...coords } };
        return { place: fallback, issue: lookup_status === 'provider_unavailable' ? 'weatherReverseUnavailable' : 'weatherReverseNoPlace' };
      } catch (error) {
        if (signal.aborted) return null;
        const issue = await issueFor(error);
        if (signal.aborted) return null;
        return { place: fallback, issue: issue === 'weatherProviderError' ? 'weatherReverseUnavailable' : issue };
      }
    },
    previewLocation(location: WeatherLocation | null) {
      if (location === null || isWeatherLocation(location)) update({ locationPreview: location });
    },
    confirmLocation() {
      if (state.locationPreview) return select(state.locationPreview);
    },
    select,
    refresh: () => requestWeather(),
    advise: requestWeather,
    cancel() {
      cancelSearch();
      if (!active) return;
      active.abort();
      active = null;
      update({ pending: null });
    },
  };
}

export const emptyAdvisoryFields = { crop: '', stage: '', moisture: '', ph: '' };

export function advisoryContext(fields: typeof emptyAdvisoryFields):
  Omit<AdvisoryInput, 'latitude' | 'longitude' | 'location_label'> | null {
  const crop = fields.crop.trim();
  const stage = fields.stage.trim();
  const moisture = fields.moisture.trim().replace(',', '.');
  const ph = fields.ph.trim().replace(',', '.');
  const numeric = /^\d+(?:\.\d+)?$|^\.\d+$/;
  if (crop.length > 50 || stage.length > 80 || (moisture && (!numeric.test(moisture) || Number(moisture) > 100))
    || (ph && (!numeric.test(ph) || Number(ph) > 14))) return null;

  return { crop: crop || undefined, growth_stage: stage || undefined,
    soil_moisture: moisture ? Number(moisture) : undefined, soil_ph: ph ? Number(ph) : undefined };
}
