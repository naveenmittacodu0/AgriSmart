import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createApiClient } from '../src/api/client.ts';
import { apiErrorMessage } from '../src/api/error-message.ts';
import { isHealthResponse } from '../src/api/health.ts';
import { readApiConfiguration } from '../src/config/api.ts';

const baseUrl = 'https://api.example.com';
const client = createApiClient(readApiConfiguration(baseUrl));
const health = { status: 'ready', crop_model: 'loaded', disease_model: 'not_loaded' };
const degraded = { ...health, status: 'degraded', crop_model: 'unavailable' };
const isObject = (value) => value !== null && typeof value === 'object';

test('accepts and normalizes IPv4 HTTP and deployment HTTPS URLs', () => {
  assert.deepEqual(readApiConfiguration(' http://192.0.2.5:8000/ '), {
    status: 'configured', baseUrl: 'http://192.0.2.5:8000',
  });
  assert.deepEqual(readApiConfiguration('HTTPS://API.Example.com/service///'), {
    status: 'configured', baseUrl: `${baseUrl}/service`,
  });
});

test('rejects missing or malformed API URLs without sending any request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  assert.equal(readApiConfiguration(undefined).status, 'missing');
  for (const url of [
    'api.example.com', 'ftp://api.example.com', 'http://', 'http:///api.example.com',
    'http://-bad.example.com', 'http://256.0.0.1', 'http://127.1', 'http://api.example.com:65536',
    'http://api.example.com:0', 'https://name:password@api.example.com', 'https://@api.example.com',
    `${baseUrl}?`, `${baseUrl}#`, `${baseUrl}/with space`, `${baseUrl}/bad%escape`,
  ]) {
    assert.equal(readApiConfiguration(url).status, 'invalid', url);
  }
  await assert.rejects(createApiClient(readApiConfiguration('invalid')).get('/health', isHealthResponse),
    { failure: { kind: 'configuration' } });
  assert.equal(fetch.mock.callCount(), 0);
});

test('GET validates successful JSON and accepts a reachable server with a degraded crop model', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(degraded));
  assert.deepEqual(await client.get('/health', isHealthResponse), degraded);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, `${baseUrl}/health`);
  assert.equal(options.method, 'GET');
  assert.equal(options.body, undefined);
  assert.equal(options.headers.Accept, 'application/json');
});

test('JSON POST serializes its body and multipart leaves the boundary to fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ result: true }));
  assert.deepEqual(await client.postJson('/assistant', { question: 'How should I water my crop?' }, isObject),
    { result: true });
  const form = new FormData();
  form.append('file', new Blob(['mock'], { type: 'image/png' }), 'leaf.png');
  await client.postForm('/detect-disease', form, isObject);
  const [, json] = fetch.mock.calls[0].arguments;
  const [, multipart] = fetch.mock.calls[1].arguments;
  assert.equal(json.method, 'POST');
  assert.equal(json.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(json.body), { question: 'How should I water my crop?' });
  assert.equal(multipart.method, 'POST');
  assert.equal(multipart.headers['Content-Type'], undefined);
  assert.equal(multipart.body, form);
});

test('times out while waiting for headers and aborts fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  await assert.rejects(client.get('/health', isHealthResponse, { timeoutMs: 10 }),
    { failure: { kind: 'timeout' } });
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
});

test('times out while reading the response body', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, text: () => new Promise(() => {}) }));
  await assert.rejects(client.get('/health', isHealthResponse, { timeoutMs: 10 }),
    { failure: { kind: 'timeout' } });
});

test('cancels an in-flight request and skips an already-aborted request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const controller = new AbortController();
  const pending = client.get('/health', isHealthResponse, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { failure: { kind: 'cancelled' } });
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  await assert.rejects(client.get('/health', isHealthResponse, { signal: controller.signal }),
    { failure: { kind: 'cancelled' } });
  assert.equal(fetch.mock.callCount(), 1);
});

test('rejects invalid JSON and valid JSON with the wrong shape', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('<html>Wrong server</html>'));
  await assert.rejects(client.get('/health', isHealthResponse), { failure: { kind: 'unexpected_response' } });
  fetch.mock.mockImplementation(async () => Response.json({ status: 'ready' }));
  await assert.rejects(client.get('/health', isHealthResponse), { failure: { kind: 'unexpected_response' } });
});

test('normalizes FastAPI validation errors without exposing request values or internal text', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    detail: [{ loc: ['body', 'question'], msg: 'Internal details', input: 'Private value' }],
  }, { status: 422 }));
  await assert.rejects(client.postJson('/assistant', {}, isObject), {
    message: 'HTTP 422', failure: { kind: 'http', status: 422, detailKind: 'validation', retryAfterMs: null },
  });
});

test('maps a transport failure to a safe network error', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Internal network information'); });
  await assert.rejects(client.get('/health', isHealthResponse), { message: 'network', failure: { kind: 'network' } });
});

test('reads rate-limit delay in seconds without retrying a POST', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'Too many requests' }, {
    status: 429, headers: { 'Retry-After': '12' },
  }));
  await assert.rejects(client.postJson('/assistant', { question: 'A valid question' }, isObject), {
    failure: { kind: 'http', status: 429, detailKind: 'message', retryAfterMs: 12_000 },
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test('keeps a server-busy status and reads an HTTP-date retry hint with a non-JSON body', async (t) => {
  const now = Date.parse('Mon, 28 Dec 2026 10:00:00 GMT');
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Service unavailable', {
    status: 503, headers: { 'Retry-After': 'Mon, 28 Dec 2026 10:00:05 GMT' },
  }));
  await assert.rejects(client.get('/health', isHealthResponse), {
    failure: { kind: 'http', status: 503, detailKind: null, retryAfterMs: 5_000 },
  });
  assert.equal(fetch.mock.callCount(), 1);
});

test('maps connection and requested HTTP failures to safe translation keys', () => {
  assert.equal(apiErrorMessage({ kind: 'network' }), 'apiNetwork');
  assert.equal(apiErrorMessage({ kind: 'timeout' }), 'apiTimeout');
  assert.equal(apiErrorMessage({ kind: 'unexpected_response' }), 'apiUnexpected');
  assert.equal(apiErrorMessage({ kind: 'cancelled' }), null);
  const statuses = {
    400: 'apiBadRequest', 413: 'apiTooLarge', 415: 'apiUnsupportedFormat', 422: 'apiValidation',
    429: 'apiRateLimit', 500: 'apiServerError', 502: 'apiUpstreamError', 503: 'apiServerBusy',
  };
  for (const [status, key] of Object.entries(statuses)) {
    assert.equal(apiErrorMessage({ kind: 'http', status: Number(status) }), key);
  }
});
