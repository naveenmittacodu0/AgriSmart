import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const url = 'https://api.example.com';
process.env.EXPO_PUBLIC_API_BASE_URL = url;
const { ApiError } = await import('../src/api/client.ts');
const { fetchWeather, fetchWeatherAdvisory, isAdvisoryResponse, isWeatherResponse, reverseWeatherLocation,
  searchWeatherLocations, validCoordinates } =
  await import('../src/api/weather.ts');
const { advisoryContext, createWeatherStore, emptyAdvisoryFields, isApproximateLocation, locationLabel, readSavedWeather, weatherStatus } =
  await import('../src/features/weather/state.ts');

const place = { name: 'Example', admin1: 'North', country: 'Example Country', latitude: 16.51, longitude: 80.65, source: 'Open-Meteo' };
const nearby = { ...place, name: 'Example', admin1: 'South', latitude: 17 };
const currentTime = '2030-01-02T10:15';
const now = Date.parse('2030-01-02T04:46:00Z');
const forecast = {
  latitude: 16.51, longitude: 80.65, timezone: 'Asia/Kolkata', source: 'Open-Meteo', cache: 'live',
  updated_at: '2030-01-02T04:45:00+00:00',
  current: { time: currentTime, temperature_2m: 25.1, relative_humidity_2m: 65, precipitation: 0, wind_speed_10m: 4, weather_code: 2 },
  hourly: { time: ['2030-01-02T10:00'], precipitation_probability: [15] },
  daily: { time: ['2030-01-02'], temperature_2m_max: [28], temperature_2m_min: [18], precipitation_probability_max: [25] },
  units: { current: { temperature_2m: '°C', precipitation: 'mm' }, daily: { temperature_2m_max: '°C' }, hourly: { precipitation_probability: '%' } },
};
const reply = {
  location: { latitude: place.latitude, longitude: place.longitude, label: 'Example' },
  weather: { ...forecast, cache: 'fresh' },
  advisory: {
    alerts: [{ level: 'info', topic: 'Rain planning', message: 'Test alert' }], tips: ['Test field tip'],
    suitability: { crop: null, growth_stage: null, assessment: 'Weather stress screening only',
      heat_days_35c_or_more: 0, cold_nights_below_5c: 0, note: 'Test stress note' },
    soil_context: { soil_moisture_percent: null, soil_ph: null, note: 'Test soil note' }, risk_note: 'Test risk note',
  },
};

function memoryStorage(initial = null) {
  let value = initial;
  return { getItem: async () => value, setItem: async (_key, next) => { value = next; }, read: () => value };
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test('accepts current and aligned daily/hourly forecast values including zero and null', () => {
  assert.equal(isWeatherResponse(forecast), true);
  assert.equal(isWeatherResponse({ ...forecast, current: { ...forecast.current, precipitation: null }, cache: 'stale' }), true);
  for (const invalid of [
    { ...forecast, latitude: 90.01 }, { ...forecast, updated_at: '2030-01-02' }, { ...forecast, cache: 'unknown' },
    { ...forecast, current: { ...forecast.current, temperature_2m: '25.1' } },
    { ...forecast, hourly: { ...forecast.hourly, precipitation_probability: [] } },
    { ...forecast, daily: { ...forecast.daily, time: ['wrong date'] } },
    { ...forecast, daily: { ...forecast.daily, temperature_2m_max: [] } },
  ]) assert.equal(isWeatherResponse(invalid), false);
});

test('validates coordinates and rejects invalid requests before fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(forecast));
  assert.equal(validCoordinates({ latitude: 0, longitude: 0 }), true);
  for (const latitude of [NaN, Infinity, -91, '16.51']) {
    await assert.rejects(fetchWeather({ latitude, longitude: 0 }), { failure: { kind: 'configuration' } });
  }
  await assert.rejects(fetchWeather({ latitude: 0, longitude: 181 }), { failure: { kind: 'configuration' } });
  await assert.rejects(searchWeatherLocations(' a '), { failure: { kind: 'configuration' } });
  assert.equal(fetch.mock.callCount(), 0);
});

test('search returns all matching places, preserves region/country and accepts no matches', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [place, nearby] }));
  assert.deepEqual(await searchWeatherLocations(' Example & Town '), [place, nearby]);
  assert.equal(fetch.mock.calls[0].arguments[0], `${url}/weather/geocode?q=Example%20%26%20Town`);
  fetch.mock.mockImplementation(async () => Response.json({ results: [] }));
  assert.deepEqual(await searchWeatherLocations('No match'), []);
  fetch.mock.mockImplementation(async () => Response.json({ results: [{ ...place, longitude: 181 }] }));
  await assert.rejects(searchWeatherLocations('Bad place'), { failure: { kind: 'unexpected_response' } });
});

test('weather cancellation and endpoint timeout abort the shared fetch signal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const controller = new AbortController();
  const aborted = assert.rejects(fetchWeather(place, { signal: controller.signal }), { failure: { kind: 'cancelled' } });
  controller.abort();
  await aborted;
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  const pending = fetchWeather(place);
  t.mock.timers.tick(15_999);
  assert.equal(fetch.mock.calls[1].arguments[1].signal.aborted, false);
  const timedOut = assert.rejects(pending, { failure: { kind: 'timeout' } });
  t.mock.timers.tick(1);
  await timedOut;
  assert.equal(fetch.mock.calls[1].arguments[1].signal.aborted, true);
});

test('only selects a place on explicit confirmation and coalesces duplicate search and forecast requests', async () => {
  const query = deferred();
  const weather = deferred();
  const storage = memoryStorage();
  let searches = 0;
  let forecasts = 0;
  const store = createWeatherStore(storage, async () => false, {
    search: () => { searches++; return query.promise; },
    forecast: () => { forecasts++; return weather.promise; }, advisory: fetchWeatherAdvisory,
  });
  await store.restore();
  const first = store.search('Example');
  const second = store.search(' example ');
  assert.equal(first, second);
  query.resolve([place, nearby]);
  assert.deepEqual(await first, { state: 'results', places: [place, nearby] });
  assert.equal(searches, 1);
  assert.equal(store.getSnapshot().location, null);
  const selected = store.select(nearby);
  await store.refresh();
  await store.select(nearby);
  assert.equal(forecasts, 1);
  weather.resolve(forecast);
  await selected;
  assert.equal(store.getSnapshot().location.admin1, 'South');
  assert.equal(store.getSnapshot().snapshot.forecast, forecast);
});

test('replacing a location aborts its old forecast and ignores a late result', async () => {
  const first = deferred();
  let oldSignal;
  const store = createWeatherStore(memoryStorage(), async () => false, {
    search: searchWeatherLocations, advisory: fetchWeatherAdvisory,
    forecast: (chosen, options) => {
      if (chosen === place) { oldSignal = options.signal; return first.promise; }
      return Promise.resolve({ ...forecast, latitude: nearby.latitude });
    },
  });
  await store.restore();
  const old = store.select(place);
  await store.select(nearby);
  assert.equal(oldSignal.aborted, true);
  first.resolve(forecast);
  await old;
  assert.equal(store.getSnapshot().location, nearby);
  assert.equal(store.getSnapshot().snapshot.forecast.latitude, nearby.latitude);
});

test('a new place search cancels the previous search and discards its late results', async () => {
  const previous = deferred();
  let previousSignal;
  const store = createWeatherStore(memoryStorage(), async () => false, {
    forecast: fetchWeather, advisory: fetchWeatherAdvisory,
    search: (query, options) => {
      if (query === 'Old town') { previousSignal = options.signal; return previous.promise; }
      return Promise.resolve([nearby]);
    },
  });
  const old = store.search('Old town');
  assert.deepEqual(await store.search('New town'), { state: 'results', places: [nearby] });
  assert.equal(previousSignal.aborted, true);
  previous.resolve([place]);
  assert.deepEqual(await old, { state: 'cancelled' });
});

test('restores only valid saved weather, labels it cached, and retains it after an offline failure', async () => {
  const raw = JSON.stringify({ location: place, snapshot: { forecast, receivedAt: now } });
  assert.equal(readSavedWeather(raw).snapshot.fromDevice, true);
  assert.equal(readSavedWeather('broken json').location, null);
  assert.equal(readSavedWeather(JSON.stringify({ location: place, snapshot: { forecast, receivedAt: 'yesterday' } })).snapshot, null);
  let requests = 0;
  const store = createWeatherStore(memoryStorage(raw), async () => true, {
    search: searchWeatherLocations, advisory: fetchWeatherAdvisory,
    forecast: async () => { requests++; throw new ApiError({ kind: 'network' }); },
  });
  await store.restore();
  assert.equal(requests, 0);
  assert.equal(weatherStatus(store.getSnapshot().snapshot, false, now), 'weatherDeviceCache');
  await store.refresh();
  assert.equal(requests, 1);
  assert.equal(store.getSnapshot().weatherIssue, 'weatherOffline');
  assert.equal(store.getSnapshot().snapshot.forecast.current.temperature_2m, 25.1);
  assert.equal(weatherStatus({ forecast, receivedAt: now, fromDevice: false }, false, now + 15 * 60_000), 'weatherOlderData');
  assert.equal(weatherStatus({ forecast: { ...forecast, cache: 'stale' }, receivedAt: now, fromDevice: false }, false, now), 'weatherOlderData');
});

test('a nonempty valid response is persisted and restored while a clear removes it', async () => {
  const storage = memoryStorage();
  const store = createWeatherStore(storage, async () => false, { forecast: async () => forecast,
    advisory: fetchWeatherAdvisory, search: searchWeatherLocations });
  await store.restore();
  await store.select(place);
  await new Promise(setImmediate);
  assert.equal(readSavedWeather(storage.read()).snapshot.forecast.updated_at, forecast.updated_at);
  store.select(null);
  await new Promise(setImmediate);
  assert.deepEqual(readSavedWeather(storage.read()), { location: null, snapshot: null });
});

test('an empty response retains the previous saved weather and identifies the empty result', async () => {
  const storage = memoryStorage(JSON.stringify({ location: place, snapshot: { forecast, receivedAt: now } }));
  const empty = { ...forecast, current: {}, hourly: { time: [] },
    daily: { time: [], temperature_2m_min: [], temperature_2m_max: [] } };
  assert.equal(isWeatherResponse(empty), true);
  const store = createWeatherStore(storage, async () => false, { forecast: async () => empty,
    advisory: fetchWeatherAdvisory, search: searchWeatherLocations });
  await store.restore();
  await store.refresh();
  assert.equal(store.getSnapshot().weatherIssue, 'weatherNoReadings');
  assert.deepEqual(store.getSnapshot().snapshot.forecast, forecast);
  assert.deepEqual(readSavedWeather(storage.read()).snapshot.forecast, forecast);
});

test('handles provider and backend failures distinctly and honors a shared rate-limit delay', async (t) => {
  let clock = now;
  t.mock.method(Date, 'now', () => clock);
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'limit' },
    { status: 429, headers: { 'Retry-After': '3' } }));
  const store = createWeatherStore(memoryStorage(), async () => false);
  await store.restore();
  await store.select(place);
  assert.equal(store.getSnapshot().weatherIssue, 'weatherRateLimited');
  assert.equal(store.getSnapshot().retryAt, now + 3000);
  await store.refresh();
  await store.advise({});
  assert.deepEqual(await store.search('Town'), { state: 'failed', issue: 'apiRetryWait' });
  assert.equal(fetch.mock.callCount(), 1);
  clock += 3000;
  fetch.mock.mockImplementation(async () => Response.json({ detail: 'provider' }, { status: 502 }));
  await store.refresh();
  assert.equal(store.getSnapshot().weatherIssue, 'weatherProviderError');
  fetch.mock.mockImplementation(async () => Response.json({ detail: 'busy' }, { status: 503, headers: { 'Retry-After': '1' } }));
  await store.refresh();
  assert.equal(store.getSnapshot().weatherIssue, 'apiServerBusy');
  assert.equal(store.getSnapshot().retryAt, now + 4000);
  clock += 1000;
  fetch.mock.mockImplementation(async () => { throw new TypeError('Network failure'); });
  await store.refresh();
  assert.equal(store.getSnapshot().weatherIssue, 'weatherBackendError');
});

test('validates advisory fields, preserves English content and shares the returned weather', async (t) => {
  assert.deepEqual(advisoryContext({ ...emptyAdvisoryFields, crop: ' Rice ', moisture: '20,5', ph: '6.4' }),
    { crop: 'Rice', growth_stage: undefined, soil_moisture: 20.5, soil_ph: 6.4 });
  assert.equal(advisoryContext({ ...emptyAdvisoryFields, ph: '14.1' }), null);
  assert.equal(advisoryContext({ ...emptyAdvisoryFields, moisture: '-1' }), null);
  assert.equal(isAdvisoryResponse(reply), true);
  assert.equal(isAdvisoryResponse({ ...reply, advisory: { alerts: [], tips: ['missing fields'] } }), false);
  const fetch = t.mock.method(globalThis, 'fetch', async (path) => Response.json(path.endsWith('-advisory') ? reply : forecast));
  const store = createWeatherStore(memoryStorage(), async () => false);
  await store.restore();
  await store.select(place);
  await store.advise({ soil_moisture: 20 });
  const [path, request] = fetch.mock.calls[1].arguments;
  assert.equal(path, `${url}/weather-advisory`);
  assert.equal(request.method, 'POST');
  assert.deepEqual(JSON.parse(request.body), { latitude: place.latitude, longitude: place.longitude,
    location_label: 'Example, North, Example Country', soil_moisture: 20 });
  assert.deepEqual(store.getSnapshot().advisory.advisory.tips, ['Test field tip']);
  assert.equal(store.getSnapshot().snapshot.forecast.cache, 'fresh');
  assert.equal(fetch.mock.callCount(), 2);
});

test('keeps all three interface dictionaries aligned', () => {
  assert.deepEqual(Object.keys(hi).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(te).sort(), Object.keys(en).sort());
  assert.ok(hi.weatherProviderError);
  assert.ok(te.weatherAdvisoryEnglish);
});

test('reverse geocoding accepts a town with no village and displays available components once', async (t) => {
  const resolved = { ...place, name: 'Example Town', town: 'Example Town', village: null, district: 'North District',
    state: 'North', source: 'OpenStreetMap', lookup_status: 'resolved' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(resolved));
  const result = await reverseWeatherLocation(place);
  assert.deepEqual(result, resolved);
  assert.equal(isApproximateLocation(result), true);
  assert.equal(locationLabel(result), 'Example Town, North District, North, Example Country');
  assert.equal(fetch.mock.calls[0].arguments[0], `${url}/weather/reverse-geocode?latitude=16.51&longitude=80.65`);
  fetch.mock.mockImplementation(async () => Response.json({ ...resolved, district: 10 }));
  await assert.rejects(reverseWeatherLocation(place), { failure: { kind: 'unexpected_response' } });
});

test('GPS preview can be cancelled or corrected with manual search before a single confirmation saves it', async (t) => {
  const detected = { ...place, name: 'Detected Village', village: 'Detected Village', source: 'OpenStreetMap' };
  const raw = JSON.stringify({ location: place, snapshot: { forecast, receivedAt: now } });
  const storage = memoryStorage(raw);
  const fetch = t.mock.method(globalThis, 'fetch', async (path) => Response.json(path.includes('/reverse-geocode')
    ? detected : path.includes('/geocode') ? { results: [nearby] } : forecast));
  const store = createWeatherStore(storage, async () => false);
  await store.restore();
  const preview = await store.resolveDevicePlace({ latitude: place.latitude, longitude: place.longitude }, new AbortController().signal);
  store.previewLocation(preview.place);
  assert.equal(store.getSnapshot().locationPreview.name, 'Detected Village');
  assert.equal(store.getSnapshot().location.name, place.name);
  assert.equal(storage.read(), raw);
  store.previewLocation(null);
  await store.confirmLocation();
  assert.equal(fetch.mock.callCount(), 1);
  const matches = await store.search('Example');
  store.previewLocation(matches.places[0]);
  assert.equal(storage.read(), raw);
  assert.equal(fetch.mock.callCount(), 2);
  await store.confirmLocation();
  await store.confirmLocation();
  await new Promise(setImmediate);
  assert.equal(store.getSnapshot().locationPreview, null);
  assert.deepEqual(readSavedWeather(storage.read()).location, nearby);
  assert.equal(fetch.mock.callCount(), 3);
  store.previewLocation(preview.place);
  await store.confirmLocation();
  await new Promise(setImmediate);
  assert.deepEqual(readSavedWeather(storage.read()).location, detected);
  assert.equal(fetch.mock.callCount(), 4);
});

test('GPS lookup failures offer an unsaved coordinate fallback and cancellation discards it', async (t) => {
  const coords = { latitude: 16.512, longitude: 80.653 };
  const fallback = { ...coords, name: null, source: 'coordinates' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ...fallback, lookup_status: 'provider_unavailable' }));
  const storage = memoryStorage();
  const store = createWeatherStore(storage, async () => false);
  await store.restore();
  const controller = new AbortController();
  assert.deepEqual(await store.resolveDevicePlace(coords, controller.signal), { place: fallback, issue: 'weatherReverseUnavailable' });
  fetch.mock.mockImplementation(async () => Response.json({ ...fallback, lookup_status: 'not_found' }));
  assert.deepEqual(await store.resolveDevicePlace(coords, controller.signal), { place: fallback, issue: 'weatherReverseNoPlace' });
  fetch.mock.mockImplementation(async () => { throw new TypeError('network'); });
  assert.deepEqual(await store.resolveDevicePlace(coords, controller.signal), { place: fallback, issue: 'weatherBackendError' });
  fetch.mock.mockImplementation(() => new Promise(() => {}));
  const pending = store.resolveDevicePlace(coords, controller.signal);
  controller.abort();
  assert.equal(await pending, null);
  assert.equal(storage.read(), null);
});

test('advisory distinguishes transport, provider and malformed response errors and recovers on retry', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network'); });
  const store = createWeatherStore(memoryStorage(JSON.stringify({ location: place, snapshot: { forecast, receivedAt: now } })),
    async () => false);
  await store.restore();
  const first = store.advise({});
  assert.equal(store.getSnapshot().pending, 'advisory');
  await first;
  assert.equal(store.getSnapshot().advisoryIssue, 'weatherBackendError');
  fetch.mock.mockImplementation(async () => Response.json({}, { status: 502 }));
  await store.advise({});
  assert.equal(store.getSnapshot().advisoryIssue, 'weatherProviderError');
  fetch.mock.mockImplementation(async () => Response.json({ advisory: {} }));
  await store.advise({});
  assert.equal(store.getSnapshot().advisoryIssue, 'apiUnexpected');
  fetch.mock.mockImplementation(async () => Response.json(reply));
  await store.advise({});
  assert.deepEqual(store.getSnapshot().advisory, reply);
  assert.equal(store.getSnapshot().pending, null);
  assert.equal(store.getSnapshot().advisoryIssue, null);
});

test('renders backend alert, recommendation and soil text in the advisory result component', () => {
  const require = createRequire(import.meta.url);
  const modules = {
    'react-native': { View: ({ children }) => createElement('section', null, children), Text: ({ children }) => createElement('p', null, children),
      StyleSheet: { create: (styles) => styles } },
    '@/components/status-card': { StatusCard: ({ title, description }) => createElement('article', null, title, description) },
    '@/components/ui': { SectionTitle: ({ children }) => createElement('h2', null, children) },
    '@/constants/theme': { colors: {}, space: {}, surface: {}, type: {} },
  };
  const source = readFileSync(new URL('../src/features/weather/advisory-result.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const exports = {};
  // Substitute DOM equivalents for native primitives while rendering the actual result component.
  new Function('exports', 'require', outputText)(exports, (id) => modules[id] ?? require(id));
  const render = (advisory) => renderToStaticMarkup(createElement(exports.AdvisoryResult,
    { result: { ...reply, advisory }, t: (key) => en[key] }));
  const html = render({ ...reply.advisory, soil_context: { ...reply.advisory.soil_context, soil_moisture_percent: 0 } });
  for (const expected of ['English only', 'Rain planning', 'Test alert', 'Test field tip', 'Test stress note', 'Test risk note', 'Test soil note', '0%']) {
    assert.ok(html.includes(expected), expected);
  }
  const empty = render({ ...reply.advisory, alerts: [], tips: [] });
  assert.ok(empty.includes(en.weatherNoAdvisoryAlerts));
  assert.ok(empty.includes(en.weatherNoAdvisoryTips));
  assert.ok(!empty.includes('Test field tip'));
  assert.ok(!empty.includes('Test soil note'));
});
