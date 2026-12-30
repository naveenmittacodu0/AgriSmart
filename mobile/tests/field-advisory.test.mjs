import assert from 'node:assert/strict';
import { test } from 'node:test';

import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const base = 'https://api.example.com';
process.env.EXPO_PUBLIC_API_BASE_URL = base;
const { fetchFertilizerAdvice, fetchIrrigationAdvice, fertilizerView, isFertilizerResponse, isIrrigationResponse, npkUnit } =
  await import('../src/api/field-advisory.ts');
const { soilFields, irrigationFields, validateFieldInput } = await import('../src/features/field-advisory/form.ts');
const { createFieldSubmission } = await import('../src/features/field-advisory/submission.ts');
const { irrigationWeather, isCurrentWeatherImport } = await import('../src/features/field-advisory/weather-context.ts');

const soil = { crop: 'rice', nitrogen: 100, phosphorus: 10, potassium: 80, ph: 6.5 };
const irrigation = { crop: 'rice', soil_moisture: 15, rainfall_mm_7d: 2, temperature: 36, humidity: 30 };
const fertilizerReply = {
  success: true, crop: 'rice', npk_unit: 'kg/ha', soil_ph: 6.5, soil_ph_status: 'Near neutral',
  nutrient_status: { Nitrogen: 'Low', Phosphorus: 'Low', Potassium: 'Low' },
  deficiencies: ['Nitrogen', 'Phosphorus', 'Potassium'], fertilizer_suggestions: ['Synthetic test suggestion'],
  note: 'Preliminary screening only.',
};
const irrigationReply = { success: true, crop: 'rice', status: 'Consider irrigation',
  recommendation: 'Check the root zone and consider irrigation soon.', note: 'Screening guidance only.' };
const soilValues = { nitrogen: '१००', phosphorus: '౧౦', potassium: '80', ph: '6,5' };
const irrigationValues = { soil_moisture: '15', rainfall_mm_7d: '2', temperature: '36', humidity: '30' };

test('validates soil measurements and localized numbers without conversion', () => {
  assert.deepEqual(validateFieldInput(soilFields, soilValues, 'rice', npkUnit), { valid: true, input: soil });
  for (const [field, value, error] of [
    ['nitrogen', '-1', 'cropNonnegative'], ['phosphorus', '1e2', 'cropInvalidNumber'],
    ['potassium', '9'.repeat(350), 'cropInvalidNumber'], ['ph', '15', 'cropPhRange'], ['ph', '-0.1', 'cropPhRange'],
    ['ph', '', 'cropRequired'], ['nitrogen', '20 ppm', 'cropInvalidNumber'],
  ]) {
    const result = validateFieldInput(soilFields, { ...soilValues, [field]: value }, 'rice', npkUnit);
    assert.equal(result.valid, false);
    assert.equal(result.errors[field], error);
  }
  assert.equal(validateFieldInput(soilFields, soilValues, 'Rice', npkUnit).cropError, true);
  for (const ph of ['0', '14']) assert.equal(validateFieldInput(soilFields, { ...soilValues, ph }, 'rice', npkUnit).valid, true);
});

test('requires explicit compatible NPK units and does not send a unit field', () => {
  for (const unit of [undefined, '', 'ppm', 'mg/kg', 'other']) {
    assert.equal(validateFieldInput(soilFields, soilValues, 'rice', unit).unitError, true);
  }
  assert.equal('unit' in validateFieldInput(soilFields, soilValues, 'rice', npkUnit).input, false);
});

test('requires measured soil moisture and observed rainfall within the API bounds', () => {
  assert.deepEqual(validateFieldInput(irrigationFields, irrigationValues, 'rice'), { valid: true, input: irrigation });
  for (const [field, value] of [['soil_moisture', ''], ['soil_moisture', '101'], ['rainfall_mm_7d', ''],
    ['rainfall_mm_7d', '2000.1'], ['temperature', '71'], ['humidity', '-1']]) {
    const result = validateFieldInput(irrigationFields, { ...irrigationValues, [field]: value }, 'rice');
    assert.equal(result.valid, false);
    assert.ok(result.errors[field]);
  }
  assert.equal(validateFieldInput(irrigationFields, {}, 'rice').errors.soil_moisture, 'fieldMoistureRequired');
  assert.equal(validateFieldInput(irrigationFields,
    { soil_moisture: '0', rainfall_mm_7d: '0', temperature: '−50', humidity: '100' }, 'rice').valid, true);
});

test('validates fertilizer response units, fields and internally consistent nutrient status', () => {
  assert.equal(isFertilizerResponse(fertilizerReply), true);
  for (const invalid of [null, [], { ...fertilizerReply, npk_unit: undefined }, { ...fertilizerReply, npk_unit: 'mg/kg' },
    { ...fertilizerReply, soil_ph: '6.5' }, { ...fertilizerReply, soil_ph: 15 }, { ...fertilizerReply, soil_ph_status: ['Acidic'] },
    { ...fertilizerReply, deficiencies: ['Nitrogen', 'Nitrogen'] }, { ...fertilizerReply, deficiencies: [] },
    { ...fertilizerReply, nutrient_status: {} }, { ...fertilizerReply, fertilizer_suggestions: [0] }]) {
    assert.equal(isFertilizerResponse(invalid), false);
  }
});

test('fertilizer display excludes unvalidated classifications, text suggestions and new rate fields', () => {
  const view = fertilizerView({ ...fertilizerReply, fertilizer_rate_kg_ha: 80, lime_dose: '2 kg' });
  assert.deepEqual(view, { soil_ph: 6.5, npk_unit: npkUnit, note: fertilizerReply.note });
});

test('validates irrigation status, English recommendation and limitations note', () => {
  for (const status of ['Consider irrigation', 'Monitor', 'No immediate signal']) {
    assert.equal(isIrrigationResponse({ ...irrigationReply, status }), true);
  }
  for (const invalid of [null, { ...irrigationReply, success: false }, { ...irrigationReply, status: 'Water now' },
    { ...irrigationReply, recommendation: ' ' }, { ...irrigationReply, note: false }, { ...irrigationReply, crop: '' }]) {
    assert.equal(isIrrigationResponse(invalid), false);
  }
});

test('posts the exact endpoint fields and rejects a response for the wrong submission', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => Response.json(
    url.endsWith('/fertilizer-advice') ? fertilizerReply : irrigationReply));
  assert.deepEqual(await fetchFertilizerAdvice(soil), fertilizerReply);
  assert.deepEqual(await fetchIrrigationAdvice(irrigation), irrigationReply);
  for (const [index, endpoint, payload] of [[0, 'fertilizer-advice', soil], [1, 'irrigation-advice', irrigation]]) {
    const [url, options] = fetch.mock.calls[index].arguments;
    assert.equal(url, `${base}/${endpoint}`);
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), payload);
  }
  await assert.rejects(fetchFertilizerAdvice({ ...soil, ph: 7 }), { failure: { kind: 'unexpected_response' } });
  await assert.rejects(fetchIrrigationAdvice({ ...irrigation, crop: 'maize' }), { failure: { kind: 'unexpected_response' } });
});

test('maps network and validation failures, then allows a successful manual retry', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('private network detail'); });
  const request = createFieldSubmission(fetchFertilizerAdvice);
  const updates = [];
  const update = (state) => updates.push(state);
  await request.submit(soil, update);
  assert.deepEqual(updates.at(-1), { state: 'error', failure: { kind: 'network' } });
  fetch.mock.mockImplementation(async () => Response.json({ detail: [{ msg: 'private validation detail' }] }, { status: 422 }));
  await request.submit(soil, update);
  assert.deepEqual(updates.at(-1).failure, { kind: 'http', status: 422, detailKind: 'validation', retryAfterMs: null });
  fetch.mock.mockImplementation(async () => Response.json(fertilizerReply));
  await request.submit(soil, update);
  assert.deepEqual(updates.at(-1), { state: 'success', input: soil, result: fertilizerReply });
});

test('suppresses duplicates, aborts fetch, and leaves the next request usable', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const request = createFieldSubmission(fetchIrrigationAdvice);
  const updates = [];
  const update = (state) => updates.push(state);
  const pending = request.submit(irrigation, update);
  await request.submit(irrigation, update);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(request.cancel(), true);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  fetch.mock.mockImplementation(async () => Response.json(irrigationReply));
  await request.submit(irrigation, update);
  await pending;
  assert.deepEqual(updates.map(({ state }) => state), ['loading', 'loading', 'success']);
});

test('honors Retry-After without scheduling a new submission', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 429, headers: { 'Retry-After': '3' } }));
  let now = 1000;
  const request = createFieldSubmission(fetchIrrigationAdvice, () => now);
  const update = () => {};
  await request.submit(irrigation, update);
  assert.equal(request.retryAt(), 4000);
  now = 3999;
  await request.submit(irrigation, update);
  assert.equal(fetch.mock.callCount(), 1);
  now = 4000;
  await request.submit(irrigation, update);
  assert.equal(fetch.mock.callCount(), 2);
});

const now = Date.parse('2030-01-02T04:46:00Z');
const place = { name: 'Example', latitude: 16.51, longitude: 80.65, source: 'Open-Meteo' };
const forecast = { cache: 'fresh', updated_at: '2030-01-02T04:45:00Z',
  current: { time: '2030-01-02T10:15', temperature_2m: 0, relative_humidity_2m: 65 },
  units: { current: { temperature_2m: '°C', relative_humidity_2m: '%' } },
  daily: { precipitation_sum: [15, 10, 3, 1, 0, 0, 20] } };
const snapshot = { forecast, fromDevice: false, receivedAt: now };

test('previews only usable current temperature and humidity from confirmed weather', () => {
  const offer = irrigationWeather(place, snapshot, false, now);
  assert.equal(offer.state, 'fresh');
  assert.equal(offer.temperature, 0);
  assert.equal(offer.humidity, 65);
  assert.equal(offer.place, 'Example');
  assert.equal('rainfall_mm_7d' in offer, false);
  assert.equal(irrigationWeather(null, snapshot, false, now).state, 'missing');
  assert.equal(irrigationWeather(place, null, false, now).state, 'missing');
  for (const current of [{ ...forecast.current, temperature_2m: null }, { ...forecast.current, relative_humidity_2m: 120 }]) {
    assert.equal(irrigationWeather(place, { ...snapshot, forecast: { ...forecast, current } }, false, now).state, 'unusable');
  }
  for (const units of [{ current: {} }, { current: { temperature_2m: '°F', relative_humidity_2m: '%' } }]) {
    assert.equal(irrigationWeather(place, { ...snapshot, forecast: { ...forecast, units } }, false, now).state, 'unusable');
  }
});

test('blocks older, failed and device-saved forecasts and expires a previously confirmed import', () => {
  const expiry = Date.parse(forecast.updated_at) + 15 * 60_000;
  const offer = irrigationWeather(place, snapshot, false, now);
  assert.equal(isCurrentWeatherImport(offer.key, offer, expiry - 1), true);
  assert.equal(isCurrentWeatherImport(offer.key, offer, expiry), false);
  assert.equal(irrigationWeather(place, snapshot, false, expiry).state, 'stale');
  assert.equal(irrigationWeather(place, { ...snapshot, fromDevice: true }, false, now).state, 'stale');
  assert.equal(irrigationWeather(place, snapshot, true, now).state, 'stale');
  assert.equal(irrigationWeather(place, { ...snapshot, forecast: { ...forecast, cache: 'stale' } }, false, now).state, 'stale');
  const otherPlace = irrigationWeather({ ...place, latitude: 17 }, snapshot, false, now);
  assert.equal(isCurrentWeatherImport(offer.key, otherPlace, now), false);
});

test('covers each advisory UI string in all three languages', () => {
  for (const key of Object.keys(en).filter((key) => key.startsWith('field'))) {
    assert.ok(te[key]?.trim(), key);
    assert.ok(hi[key]?.trim(), key);
    assert.notEqual(te[key], en[key], key);
    assert.notEqual(hi[key], en[key], key);
  }
});
