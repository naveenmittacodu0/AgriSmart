import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cropDisplayName } from '../src/i18n/crop-names.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const base = 'https://api.example.com';
process.env.EXPO_PUBLIC_API_BASE_URL = base;
const { isCropResponse, recommendCrop } = await import('../src/api/crop-recommendation.ts');
const { apiErrorMessage } = await import('../src/api/error-message.ts');
const { createCropSubmission, cropFieldOrder, cropFields, emptyCropValues, validateCropInput } =
  await import('../src/features/crop-recommendation/form.ts');

const values = { N: '90', P: '42', K: '43', temperature: '20.87974371', humidity: '82.00274423',
  ph: '6.502985292000001', rainfall: '202.9355362' };
const payload = { N: 90, P: 42, K: 43, temperature: 20.87974371, humidity: 82.00274423,
  ph: 6.502985292000001, rainfall: 202.9355362 };
const response = {
  success: true, recommended_crop: 'rice', confidence: 99,
  top_recommendations: [
    { crop: 'rice', confidence: 99 }, { crop: 'jute', confidence: 1 }, { crop: 'maize', confidence: 0 },
  ],
};

test('converts dataset-style entries to the exact ordered JSON inputs', () => {
  const result = validateCropInput(values);
  assert.deepEqual(result, { valid: true, input: payload });
  assert.deepEqual(Object.keys(result.input), ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall']);
});

test('accepts zero, signed temperatures, Telugu and Hindi digits, and decimal separators', () => {
  assert.deepEqual(validateCropInput({ N: ' ० ', P: '౦', K: '0', temperature: '−५०', humidity: '१००',
    ph: '౬,౫', rainfall: '.25' }), {
    valid: true, input: { N: 0, P: 0, K: 0, temperature: -50, humidity: 100, ph: 6.5, rainfall: 0.25 },
  });
  assert.equal(validateCropInput({ ...values, temperature: '70', humidity: '0', ph: '14', rainfall: '0' }).valid, true);
});

test('rejects missing, malformed, nonfinite, and out-of-range fields', () => {
  assert.deepEqual(validateCropInput(emptyCropValues), {
    valid: false, errors: Object.fromEntries(cropFieldOrder.map((field) => [field, 'required'])),
  });
  assert.deepEqual(validateCropInput({ N: ' ', P: 'NaN', K: '-1', temperature: '-50.1', humidity: '100.1',
    ph: '14.1', rainfall: '0x40' }), {
    valid: false, errors: { N: 'required', P: 'number', K: 'range', temperature: 'range', humidity: 'range',
      ph: 'range', rainfall: 'number' },
  });
  for (const rainfall of ['12 mm', '1,000,000', 'Infinity', '9'.repeat(400), '-0.1']) {
    assert.equal(validateCropInput({ ...values, rainfall }).valid, false);
  }
  for (const [field, value] of [['N', '-1'], ['P', '-1'], ['temperature', '71'], ['humidity', '-1'], ['ph', '-1']]) {
    assert.equal(validateCropInput({ ...values, [field]: value }).errors[field], 'range');
  }
});

test('submits valid input using the shared API and stores the submitted snapshot', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  const updates = [];
  await createCropSubmission().submit(values, (state) => updates.push(state));
  assert.deepEqual(updates, [ { state: 'loading' }, { state: 'success', input: payload, result: response } ]);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, `${base}/recommend-crop`);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(request.body), payload);
});

test('sends no request for invalid or missing values', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  const submission = createCropSubmission();
  const updates = [];
  await submission.submit(emptyCropValues, (state) => updates.push(state));
  await submission.submit({ ...values, ph: '15' }, (state) => updates.push(state));
  assert.deepEqual(updates, [{ state: 'invalid' }, { state: 'invalid' }]);
  assert.equal(fetch.mock.callCount(), 0);
});

test('keeps one in-flight request while loading even if submit is called twice', async (t) => {
  let finish;
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => { finish = resolve; }));
  const submission = createCropSubmission();
  const updates = [];
  const first = submission.submit(values, (state) => updates.push(state));
  await submission.submit(values, (state) => updates.push(state));
  assert.deepEqual(updates, [{ state: 'loading' }]);
  assert.equal(fetch.mock.callCount(), 1);
  finish(Response.json(response));
  await first;
  assert.equal(updates.at(-1).state, 'success');
});

test('cancels an active request without publishing an old result and allows a fresh submission', async (t) => {
  let finish;
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => { finish = resolve; }));
  const submission = createCropSubmission();
  const updates = [];
  const first = submission.submit(values, (state) => updates.push(state));
  assert.equal(submission.cancel(), true);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  finish(Response.json(response));
  await first;
  assert.deepEqual(updates, [{ state: 'loading' }]);
  fetch.mock.mockImplementation(async () => Response.json(response));
  await submission.submit(values, (state) => updates.push(state));
  assert.equal(updates.at(-1).state, 'success');
});

test('rejects invalid response shapes and percentages before showing a result', async (t) => {
  assert.equal(isCropResponse(response), true);
  for (const wrong of [null, { ...response, success: false }, { ...response, recommended_crop: '' },
    { ...response, confidence: '99' }, { ...response, confidence: Infinity }, { ...response, confidence: 101 },
    { ...response, top_recommendations: [] }, { ...response, top_recommendations: [{ crop: 'rice', confidence: -1 }] }]) {
    assert.equal(isCropResponse(wrong), false);
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true, recommended_crop: 'rice' }));
  await assert.rejects(recommendCrop(payload), { failure: { kind: 'unexpected_response' } });
});

test('uses safe localized errors and only submits again when requested', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Internal transport message'); });
  const submission = createCropSubmission();
  const updates = [];
  const update = (state) => updates.push(state);
  await submission.submit(values, update);
  assert.deepEqual(updates.at(-1), { state: 'error', failure: { kind: 'network' } });
  assert.equal(apiErrorMessage(updates.at(-1).failure), 'apiNetwork');
  fetch.mock.mockImplementation(async () => Response.json({ detail: [{ input: 'private input' }] }, { status: 422 }));
  await submission.submit(values, update);
  assert.equal(apiErrorMessage(updates.at(-1).failure), 'apiValidation');
  fetch.mock.mockImplementation(async () => Response.json({ detail: 'private backend error' }, { status: 500 }));
  await submission.submit(values, update);
  assert.equal(apiErrorMessage(updates.at(-1).failure), 'apiServerError');
  assert.equal(JSON.stringify(updates).includes('private'), false);
  assert.equal(fetch.mock.callCount(), 3);
});

test('keeps the crop screen localization keys present and nonempty in all three languages', () => {
  assert.deepEqual(Object.keys(te).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(hi).sort(), Object.keys(en).sort());
  const cropKeys = Object.keys(en).filter((key) => key.startsWith('crop'));
  for (const dictionary of [en, te, hi]) {
    for (const key of cropKeys) assert.ok(dictionary[key]?.trim(), key);
    for (const field of Object.values(cropFields)) {
      assert.ok(dictionary[field.label]);
      assert.ok(dictionary[field.range]);
    }
  }
  assert.equal(cropDisplayName('rice', 'te'), 'వరి');
  assert.equal(cropDisplayName('rice', 'hi'), 'धान');
  assert.equal(cropDisplayName('mothbeans', 'te'), 'మట్కీ');
  assert.equal(cropDisplayName('jute', 'te'), 'జనపనార');
  assert.equal(cropDisplayName('future_crop_id', 'hi'), 'future_crop_id');
});
