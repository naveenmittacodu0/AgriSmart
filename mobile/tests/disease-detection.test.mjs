import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';

import { diseaseDisplayName } from '../src/i18n/disease-names.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const api = 'https://api.example.com';
process.env.EXPO_PUBLIC_API_BASE_URL = api;
const { detectDisease, diseaseTimeoutMs, isDiseaseResponse } = await import('../src/api/disease-detection.ts');
const { apiErrorMessage } = await import('../src/api/error-message.ts');
const { createDiseaseSubmission } = await import('../src/features/disease-detection/submission.ts');
const { prepareLeafUpload, maxLeafBytes } = await import('../src/features/disease-detection/leaf-image.ts');

const photo = { type: 'image/jpeg', name: 'leaf.JPEG' };
const metadata = { uri: 'file:///leaf.jpg', width: 250, height: 400, fileName: photo.name,
  readBytes: async () => jpeg };
const label = 'Tomato___Early_blight';
const result = {
  success: true, predicted_disease: label, confidence: 84,
  top_predictions: [
    { disease: label, confidence: 84 },
    { disease: 'Tomato___Late_blight', confidence: 10 },
    { disease: 'Tomato___healthy', confidence: 5 },
  ],
};

function header(leading) {
  const bytes = new Uint8Array(24);
  bytes.set(leading);
  return bytes;
}

function webp(animated) {
  const bytes = header(Buffer.from('RIFF0000WEBPVP8X0000'));
  bytes[20] = animated ? 0x02 : 0;
  return bytes;
}

const jpeg = header([0xff, 0xd8, 0xff, 0xe0]);
const png = header([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('validates the actual API shape, confidence and first ranked class', () => {
  assert.equal(isDiseaseResponse(result), true);
  for (const response of [null, { ...result, success: false }, { ...result, predicted_disease: '  ' },
    { ...result, confidence: Infinity }, { ...result, confidence: -1 }, { ...result, confidence: 100.01 },
    { ...result, confidence: 83 }, { ...result, top_predictions: [] },
    { ...result, top_predictions: [null, ...result.top_predictions.slice(1)] }]) {
    assert.equal(isDiseaseResponse(response), false);
  }
});

test('recognizes JPEG, PNG and WebP by bytes and keeps or repairs their file extensions', () => {
  assert.deepEqual(prepareLeafUpload(metadata, 1000, jpeg).image, { ...photo, uri: metadata.uri,
    width: 250, height: 400, byteLength: 1000, readBytes: metadata.readBytes });
  assert.equal(prepareLeafUpload(metadata, 1000, png).image.name, 'leaf.png');
  assert.equal(prepareLeafUpload(metadata, 1000, png).image.type, 'image/png');
  assert.equal(prepareLeafUpload({ ...metadata, fileName: null }, 1000, webp(false)).image.name, 'leaf.webp');
  assert.equal(prepareLeafUpload({ ...metadata, fileName: '../leaf"\n.webp' }, 1000, webp(false)).image.name, 'leaf__.webp');
});

test('rejects unsupported or animated bytes, truncated headers, and size or dimension violations', () => {
  for (const unsupported of [header(Buffer.from('GIF89a')), webp(true), header(Buffer.from('0000ftypheic'))]) {
    assert.deepEqual(prepareLeafUpload(metadata, 1000, unsupported), { error: 'apiUnsupportedFormat' });
  }
  assert.deepEqual(prepareLeafUpload(metadata, 0, jpeg), { error: 'scanInvalidImage' });
  assert.deepEqual(prepareLeafUpload(metadata, 1000, jpeg.slice(0, 8)), { error: 'scanInvalidImage' });
  assert.deepEqual(prepareLeafUpload({ ...metadata, height: 0 }, 1000, jpeg), { error: 'scanInvalidImage' });
  assert.deepEqual(prepareLeafUpload(metadata, maxLeafBytes + 1, jpeg), { error: 'scanImageTooLarge' });
  assert.deepEqual(prepareLeafUpload({ ...metadata, width: 8001 }, 1000, jpeg), { error: 'scanDimensionsTooLarge' });
  assert.deepEqual(prepareLeafUpload({ ...metadata, width: 6000, height: 4001 }, 1000, jpeg), { error: 'scanDimensionsTooLarge' });
  assert.equal(prepareLeafUpload({ ...metadata, width: 8000, height: 3000 }, maxLeafBytes, jpeg).image.byteLength, maxLeafBytes);
});

test('hands Expo fetch one byte-readable multipart part rather than a React Native URI part', async (t) => {
  const browserForm = globalThis.FormData;
  t.after(() => { globalThis.FormData = browserForm; });
  globalThis.FormData = class {
    parts = [];
    append(...part) { this.parts.push(part); }
  };
  let reads = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, request) => {
    assert.equal(request.body.parts.length, 1);
    const [[field, file]] = request.body.parts;
    assert.equal(field, 'file');
    assert.equal(file.name, photo.name);
    assert.equal(file.type, photo.type);
    assert.equal('uri' in file, false);
    assert.equal(reads, 0);
    assert.deepEqual(await file.bytes(), jpeg);
    return Response.json(result);
  });
  assert.deepEqual(await detectDisease({ ...photo, readBytes: async () => { reads++; return jpeg; } }), result);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, `${api}/detect-disease`);
  assert.equal(request.method, 'POST');
  assert.equal(request.headers['Content-Type'], undefined);
  assert.equal(reads, 1);
});

test('reports a deleted, unreadable or empty picker file as a photo error before sending', async (t) => {
  const browserForm = globalThis.FormData;
  t.after(() => { globalThis.FormData = browserForm; });
  globalThis.FormData = class {
    append(_field, file) { this.file = file; }
  };
  let sent = 0;
  t.mock.method(globalThis, 'fetch', async (_url, request) => {
    await request.body.file.bytes();
    sent++;
    return Response.json(result);
  });
  for (const readBytes of [async () => { throw new Error('private path'); }, async () => new Uint8Array()]) {
    await assert.rejects(detectDisease({ ...photo, readBytes }), (error) => {
      assert.equal(error.message, 'upload_file');
      assert.equal(apiErrorMessage(error.failure), 'scanInvalidImage');
      return true;
    });
  }
  assert.equal(sent, 0);
});

test('sends the same bytes and metadata when a browser File is available', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  await detectDisease({ ...photo, blob: new Blob([jpeg]) });
  const file = fetch.mock.calls[0].arguments[1].body.get('file');
  assert.equal(file.name, photo.name);
  assert.equal(file.type, photo.type);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), jpeg);
});

test('uses the 90-second disease timeout and aborts the underlying request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const pending = detectDisease({ ...photo, blob: new Blob([jpeg]) });
  const signal = fetch.mock.calls[0].arguments[1].signal;
  assert.equal(diseaseTimeoutMs, 90_000);
  t.mock.timers.tick(diseaseTimeoutMs - 1);
  assert.equal(signal.aborted, false);
  const rejection = assert.rejects(pending, { failure: { kind: 'timeout' } });
  t.mock.timers.tick(1);
  await rejection;
  assert.equal(signal.aborted, true);
});

test('cancels an in-flight prediction and suppresses its result while a duplicate is blocked', async (t) => {
  let finish;
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => { finish = resolve; }));
  const request = createDiseaseSubmission();
  const changes = [];
  const image = { ...photo, blob: new Blob([jpeg]) };
  const pending = request.submit(image, (state) => changes.push(state));
  await request.submit(image, (state) => changes.push(state));
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(request.cancel(), true);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  finish(Response.json(result));
  await pending;
  assert.deepEqual(changes, [{ state: 'loading' }]);
  fetch.mock.mockImplementation(async () => Response.json(result));
  await request.submit(image, (state) => changes.push(state));
  assert.deepEqual(changes.at(-1), { state: 'success', result });
});

test('reports invalid backend JSON and a transport failure without returning a prediction', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<html>not the API</html>'));
  const input = { ...photo, blob: new Blob([jpeg]) };
  await assert.rejects(detectDisease(input), { failure: { kind: 'unexpected_response' } });
  fetch.mock.mockImplementation(async () => Response.json({ success: true, disease: label }));
  await assert.rejects(detectDisease(input), { failure: { kind: 'unexpected_response' } });
  fetch.mock.mockImplementation(async () => { throw new Error('private transport details'); });
  await assert.rejects(detectDisease(input), { message: 'network', failure: { kind: 'network' } });
});

test('preserves upload HTTP errors and hands Retry-After to the submission state', async (t) => {
  let now = 5000;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  const image = { ...photo, blob: new Blob([jpeg]) };
  for (const status of [400, 408, 413, 415, 422, 429, 503]) {
    fetch.mock.mockImplementation(async () => Response.json({ detail: 'internal test detail' }, { status }));
    await assert.rejects(detectDisease(image), {
      message: `HTTP ${status}`, failure: { kind: 'http', status, detailKind: 'message', retryAfterMs: null },
    });
  }
  fetch.mock.mockImplementation(async () => Response.json({ detail: 'busy' }, { status: 503, headers: { 'Retry-After': '2' } }));
  const request = createDiseaseSubmission();
  const changes = [];
  const update = (state) => changes.push(state);
  await request.submit(image, update);
  assert.equal(changes.at(-1).retryAt, 7000);
  await request.submit({ ...image, name: 'other.jpg' }, update);
  assert.equal(fetch.mock.callCount(), 8);
  assert.equal(changes.length, 2);
  now = 7000;
  fetch.mock.mockImplementation(async () => Response.json(result));
  await request.submit(image, update);
  assert.equal(changes.at(-1).state, 'success');
});

test('keeps the three dictionaries aligned and presents canonical classes separately from display names', () => {
  assert.deepEqual(Object.keys(te).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(hi).sort(), Object.keys(en).sort());
  assert.deepEqual(diseaseDisplayName('Corn_(maize)___Common_rust_', 'en'), { crop: 'Maize', disease: 'Common rust' });
  assert.deepEqual(diseaseDisplayName('Tomato___healthy', 'hi'), { crop: 'टमाटर', disease: 'स्वस्थ श्रेणी' });
  assert.equal(diseaseDisplayName('Grape___Esca_(Black_Measles)', 'te').disease, 'Esca (black measles)');
  assert.deepEqual(diseaseDisplayName('future_class', 'hi'), { crop: null, disease: 'future class' });
});
