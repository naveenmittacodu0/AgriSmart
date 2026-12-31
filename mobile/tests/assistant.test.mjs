import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assistantTechnologies } from '../src/api/assistant-technologies.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';

const baseUrl = 'https://api.example.com';
process.env.EXPO_PUBLIC_API_BASE_URL = baseUrl;
const { askAssistant, assistantDraftLimit, assistantErrorMessage, buildAssistantRequest, isAssistantResponse } =
  await import('../src/api/assistant.ts');
const { createConversation } = await import('../src/features/assistant/conversation.ts');

const reply = { success: true, answer: 'Check the root zone for moisture.', provider: 'Groq', model: 'test-model' };
const draft = 'How do I check soil moisture?';

test('posts only the current question and language preference through the FastAPI contract', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(reply));
  const examples = [
    ['en', 'English', reply.answer],
    ['te', 'Telugu', 'వేర్ల దగ్గర నేల తేమను పరిశీలించండి.'],
    ['hi', 'Hindi', 'जड़ों के पास मिट्टी की नमी जाँचें।'],
  ];
  for (const [index, [language, name, answer]] of examples.entries()) {
    const localizedReply = { ...reply, answer };
    fetch.mock.mockImplementation(async () => Response.json(localizedReply));
    const { input } = buildAssistantRequest(`  ${draft}  `, language);
    assert.deepEqual(await askAssistant(input), localizedReply);
    assert.deepEqual(assistantTechnologies.getSnapshot().answers, { model: localizedReply.model, provider: 'Groq' });
    const [url, options] = fetch.mock.calls[index].arguments;
    assert.equal(url, `${baseUrl}/assistant`);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), { question: `Please answer in ${name}.\n\n${draft}` });
  }
});

test('rejects empty, short and oversized messages without a request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(reply));
  for (const blank of ['', '  \n ', ' a  ', 'ab']) {
    assert.equal(buildAssistantRequest(blank, 'te').error, 'questionShort');
    assert.equal(createConversation().ask(blank, 'te'), null);
  }
  for (const language of ['en', 'hi', 'te']) {
    const limit = assistantDraftLimit(language);
    assert.equal(buildAssistantRequest('క'.repeat(limit + 1), language).error, 'assistantQuestionLong');
    assert.equal(Array.from(buildAssistantRequest('🌱'.repeat(limit), language).input.question).length, 2000);
  }
  const validationFailure = { failure: { kind: 'http', status: 422, detailKind: 'validation', retryAfterMs: null } };
  await assert.rejects(askAssistant({ question: 'x'.repeat(2001) }), validationFailure);
  await assert.rejects(askAssistant({ question: ' ' }), validationFailure);
  assert.equal(fetch.mock.callCount(), 0);
});

test('rejects malformed assistant replies at runtime', async (t) => {
  assert.equal(isAssistantResponse(reply), true);
  const invalid = [null, [], { ...reply, answer: ' ' }, { ...reply, answer: 123 }, { ...reply, model: '' },
    { ...reply, provider: 'unknown' }, { ...reply, success: false }];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(null));
  for (const body of invalid) {
    assert.equal(isAssistantResponse(body), false);
    fetch.mock.mockImplementation(async () => Response.json(body));
    await assert.rejects(askAssistant({ question: draft }), { failure: { kind: 'unexpected_response' } });
  }
});

test('maps network failure and retries the failed message only on user action', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('private transport diagnostic'); });
  const store = createConversation();
  await store.ask(draft, 'hi');
  const failed = store.getSnapshot().turns[0];
  assert.equal(failed.state, 'failed');
  assert.deepEqual(failed.failure, { kind: 'network' });
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => Response.json(reply));
  await store.retry();
  const { turns } = store.getSnapshot();
  assert.equal(turns.length, 1);
  assert.equal(turns[0].id, failed.id);
  assert.equal(turns[0].state, 'answered');
  assert.deepEqual(turns[0].response, reply);
  assert.equal(fetch.mock.calls[0].arguments[1].body, fetch.mock.calls[1].arguments[1].body);
  assert.equal(store.retry(), null);
});

test('uses an assistant-specific timeout and aborts the fetch', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const store = createConversation();
  const pending = store.ask(draft, 'en');
  t.mock.timers.tick(31_999);
  assert.equal(store.getSnapshot().turns[0].state, 'pending');
  t.mock.timers.tick(1);
  await pending;
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.deepEqual(store.getSnapshot().turns[0].failure, { kind: 'timeout' });
});

test('blocks duplicate sends and cancels a live transport without corrupting a retry', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const store = createConversation();
  const pending = store.ask(draft, 'te');
  assert.equal(store.ask(draft, 'te'), null);
  assert.equal(store.retry(), null);
  assert.equal(fetch.mock.callCount(), 1);
  store.cancel();
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(store.getSnapshot().turns[0].state, 'cancelled');
  fetch.mock.mockImplementation(async () => Response.json(reply));
  await store.retry();
  await pending;
  assert.equal(store.getSnapshot().turns[0].state, 'answered');
});

test('honors Retry-After for new sends, retries and cleared conversations', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'rate limit' },
    { status: 429, headers: { 'Retry-After': '5' } }));
  let time = 10;
  const store = createConversation(askAssistant, () => time);
  await store.ask(draft, 'en');
  const { retryAt, turns } = store.getSnapshot();
  assert.equal(retryAt, 5010);
  assert.equal(assistantErrorMessage(turns[0].failure), 'apiRateLimit');
  time = 5009;
  assert.equal(store.retry(), null);
  assert.equal(store.ask(draft, 'en'), null);
  store.clear();
  assert.equal(store.getSnapshot().retryAt, retryAt);
  assert.equal(store.ask(draft, 'en'), null);
  assert.equal(fetch.mock.callCount(), 1);
  time = 5010;
  fetch.mock.mockImplementation(async () => Response.json(reply));
  await store.ask(draft, 'en');
  assert.equal(fetch.mock.callCount(), 2);
});

test('keeps a bounded local transcript and never includes earlier turns in requests', async () => {
  const requests = [];
  const store = createConversation(async (input) => { requests.push(input); return reply; });
  const stopListening = store.subscribe(() => {});
  for (let index = 1; index <= 20; index++) await store.ask(`Test question ${index}?`, 'en');
  const { turns } = store.getSnapshot();
  assert.equal(turns.length, 16);
  assert.equal(turns[0].question, 'Test question 5?');
  assert.ok(turns.every((turn) => turn.state === 'answered'));
  assert.deepEqual(requests.at(-1), { question: 'Please answer in English.\n\nTest question 20?' });
  stopListening();
});

test('clears a conversation and rejects late results after reset', async () => {
  let resolveLate;
  let oldSignal;
  const store = createConversation((input, options) => {
    if (input.question.includes('first')) {
      oldSignal = options.signal;
      return new Promise((resolve) => { resolveLate = resolve; });
    }
    return Promise.resolve(reply);
  });
  const initial = store.ask('The first question', 'en');
  store.clear();
  assert.equal(oldSignal.aborted, true);
  assert.deepEqual(store.getSnapshot().turns, []);
  await store.ask('A new question', 'te');
  resolveLate({ ...reply, answer: 'Stale answer' });
  await initial;
  assert.equal(store.getSnapshot().turns.length, 1);
  assert.equal(store.getSnapshot().turns[0].response.answer, reply.answer);
});

test('uses localized safe errors for backend and provider failures', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'private raw provider error' }, { status: 502 }));
  const store = createConversation();
  for (const [status, key] of [[401, 'assistantAccessError'], [403, 'assistantAccessError'], [422, 'apiValidation'],
    [429, 'apiRateLimit'], [502, 'assistantProviderError'], [503, 'assistantBusy']]) {
    fetch.mock.mockImplementation(async () => Response.json({ detail: 'private raw provider error' }, { status }));
    await store.ask(draft, 'en');
    const last = store.getSnapshot().turns.at(-1);
    assert.equal(assistantErrorMessage(last.failure), key);
    assert.equal(JSON.stringify(last.failure).includes('private'), false);
    for (const translations of [en, te, hi]) assert.ok(translations[key]?.trim());
    assert.notEqual(hi[key], en[key]);
    assert.notEqual(te[key], en[key]);
  }
  assert.equal(assistantErrorMessage({ kind: 'cancelled' }), null);
});
