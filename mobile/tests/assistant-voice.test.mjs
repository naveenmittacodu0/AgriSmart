import assert from 'node:assert/strict';
import { test } from 'node:test';

import { assistantTechnologies } from '../src/api/assistant-technologies.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';
import { te } from '../src/i18n/te.ts';
import { spokenAnswer } from '../src/features/assistant/markdown.ts';
import { chooseVoice, createSpeech, splitSpeech } from '../src/features/assistant/speech.ts';

process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.example.com';
const { ApiError } = await import('../src/api/client.ts');
const { transcribeVoice, isTranscription, isRecordingHeader, maxVoiceBytes, voiceTimeoutMs } =
  await import('../src/api/transcription.ts');
const { createVoiceRecording } = await import('../src/features/assistant/voice-recording.ts');
const { createConversation } = await import('../src/features/assistant/conversation.ts');

const bytes = Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);
const clip = { uri: 'file:///cache/voice.m4a', size: bytes.length, readBytes: async () => bytes };
const transcript = { success: true, text: 'మట్టి తేమ ఎలా చూడాలి?', language: 'te', provider: 'Groq', model: 'fixture' };
const answer = { success: true, answer: 'Check the soil.', model: 'fixture', provider: 'Groq' };

function fixture(t, send, overrides = {}, now) {
  const start = t.mock.fn(async () => 'started');
  const finish = t.mock.fn(async () => clip);
  const remove = t.mock.fn();
  const store = createVoiceRecording({ start, finish, delete: remove, ...overrides }, send, now);
  return { store, start, finish, remove };
}

class NativeForm {
  parts = new Map();
  append(key, value) { this.parts.set(key, value); }
}

function mockNativeForm(t) {
  const original = globalThis.FormData;
  globalThis.FormData = NativeForm;
  t.after(() => { globalThis.FormData = original; });
}

test('builds the Expo SDK 58 multipart request with a lazy file part and validates the language', async (t) => {
  mockNativeForm(t);
  const load = t.mock.fn(clip.readBytes);
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.example.com/assistant/transcribe');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], undefined);
    assert.equal(options.body.parts.get('language'), 'te');
    const file = options.body.parts.get('file');
    assert.equal(file.name, 'recording.m4a');
    assert.equal(file.type, 'audio/mp4');
    assert.equal(load.mock.callCount(), 0);
    assert.deepEqual(await file.bytes(), bytes);
    return Response.json(transcript);
  });
  assert.deepEqual(await transcribeVoice({ ...clip, readBytes: load }, 'te'), transcript);
  assert.deepEqual(assistantTechnologies.getSnapshot().transcription, { model: transcript.model, provider: 'Groq' });
  assert.equal(request.mock.callCount(), 1);
  assert.equal(load.mock.callCount(), 1);
  for (const invalid of [
    null, {}, { ...transcript, language: 'hi' }, { ...transcript, text: ' … ' },
    { ...transcript, text: 'x'.repeat(2001) }, { ...transcript, provider: 'other' },
  ]) assert.equal(isTranscription(invalid, 'te'), false);
});

test('rejects invalid sizes, audio bytes and files changed after recording', async (t) => {
  mockNativeForm(t);
  const request = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    await options.body.parts.get('file').bytes();
    return Response.json(transcript);
  });
  for (const size of [0, 11, maxVoiceBytes + 1, NaN]) {
    await assert.rejects(transcribeVoice({ ...clip, size }, 'te'), { failure: { kind: 'upload_file' } });
  }
  assert.equal(request.mock.callCount(), 0);
  assert.ok(isRecordingHeader(bytes));
  assert.equal(isRecordingHeader(Uint8Array.of(0)), false);
  for (const readBytes of [async () => new Uint8Array(12), async () => bytes.subarray(0, 10), async () => { throw Error(); }]) {
    await assert.rejects(transcribeVoice({ ...clip, readBytes }, 'te'), { failure: { kind: 'upload_file' } });
  }
});

test('rejects malformed service responses and aborts timed-out uploads', async (t) => {
  mockNativeForm(t);
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ...transcript, text: '' }));
  await assert.rejects(transcribeVoice(clip, 'te'), { failure: { kind: 'unexpected_response' } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  fetch.mock.mockImplementation(() => new Promise(() => {}));
  const pending = transcribeVoice(clip, 'te');
  const rejection = assert.rejects(pending, { failure: { kind: 'timeout' } });
  t.mock.timers.tick(voiceTimeoutMs);
  await rejection;
  assert.equal(fetch.mock.calls[1].arguments[1].signal.aborted, true);
});

test('requires an explicit upload and confirmation and preserves the edited text and language', async (t) => {
  const send = t.mock.fn(async () => transcript);
  const { store, start, finish, remove } = fixture(t, send);
  await Promise.all([store.start('te'), store.start('hi')]);
  assert.equal(start.mock.callCount(), 1);
  assert.equal(store.getSnapshot().phase, 'recording');
  await store.finish('file:///cache/voice.m4a');
  assert.equal(finish.mock.calls[0].arguments[0], clip.uri);
  assert.equal(store.getSnapshot().phase, 'ready');
  assert.equal(send.mock.callCount(), 0);
  const provider = t.mock.fn(async () => answer);
  const conversation = createConversation(provider);
  assert.equal(store.confirm(conversation.ask), false);
  await Promise.all([store.transcribe(), store.transcribe()]);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(store.getSnapshot().clip, clip);
  assert.equal(provider.mock.callCount(), 0);
  store.edit('  ');
  assert.equal(store.confirm(conversation.ask), false);
  store.edit('  నేల తేమ ఎలా పరీక్షించాలి?  ');
  assert.equal(store.confirm(conversation.ask), true);
  assert.equal(store.confirm(conversation.ask), false);
  assert.deepEqual(provider.mock.calls[0].arguments[0],
    { question: 'Please answer in Telugu.\n\nనేల తేమ ఎలా పరీక్షించాలి?' });
  assert.equal(conversation.getSnapshot().turns[0].language, 'te');
  assert.equal(remove.mock.callCount(), 1);
  assert.equal(store.getSnapshot().phase, 'idle');
});

test('leaves typing available on permission denial or launch failure', async (t) => {
  for (const [result, error] of [['denied', 'voicePermission'], ['settings', 'voicePermissionSettings']]) {
    const { store, finish } = fixture(t, undefined, { start: async () => result });
    await store.start('hi');
    assert.equal(store.getSnapshot().phase, 'idle');
    assert.equal(store.getSnapshot().error, error);
    assert.equal(finish.mock.callCount(), 0);
  }
  const { store } = fixture(t, undefined, { start: async () => { throw Error(); } });
  await store.start('en');
  assert.equal(store.getSnapshot().error, 'voiceRecordFailed');
});

test('cleans up capture when cancelled during startup, active recording, or finalization', async (t) => {
  let allowStart;
  const start = new Promise((resolve) => { allowStart = resolve; });
  const first = fixture(t, undefined, { start: () => start });
  const pending = first.store.start('en');
  first.store.clear();
  allowStart('started');
  await pending;
  assert.equal(first.store.getSnapshot().phase, 'idle');
  assert.equal(first.remove.mock.callCount(), 1);

  const second = fixture(t);
  await second.store.start('hi');
  await second.store.clear();
  assert.equal(second.store.getSnapshot().phase, 'idle');
  assert.equal(second.remove.mock.callCount(), 1);

  let allowFinish;
  const third = fixture(t, undefined, { finish: () => new Promise((resolve) => { allowFinish = resolve; }) });
  await third.store.start('en');
  const finalizing = third.store.finish();
  third.store.clear();
  allowFinish(clip);
  await finalizing;
  assert.equal(third.store.getSnapshot().phase, 'idle');
  assert.equal(third.remove.mock.callCount(), 1);
});

test('keeps the clip for manual retry, suppresses cancelled results, and honors quota cooldown across resets', async (t) => {
  let complete;
  let time = 100;
  const send = t.mock.fn(() => new Promise((resolve) => { complete = resolve; }));
  const { store, remove } = fixture(t, send, {}, () => time);
  await store.start('te');
  await store.finish();
  const pending = store.transcribe();
  store.cancelUpload();
  assert.equal(send.mock.calls[0].arguments[2].signal.aborted, true);
  complete(transcript);
  await pending;
  assert.equal(store.getSnapshot().phase, 'ready');
  assert.equal(store.getSnapshot().clip, clip);
  assert.equal(remove.mock.callCount(), 0);

  send.mock.mockImplementation(async () => {
    throw new ApiError({ kind: 'http', status: 429, detailKind: 'message', retryAfterMs: 5000 });
  });
  await store.transcribe();
  assert.equal(store.getSnapshot().error, 'voiceQuota');
  store.clear();
  await store.start('te');
  await store.finish();
  await store.transcribe();
  assert.equal(send.mock.callCount(), 2);
  time += 5000;
  send.mock.mockImplementation(async () => ({ ...transcript, text: '...' }));
  await store.transcribe();
  assert.equal(store.getSnapshot().error, 'voiceNoSpeech');
  assert.equal(store.getSnapshot().phase, 'ready');
});

test('selects available voices in the requested language and never falls back across languages', () => {
  const voices = [
    { identifier: 'english-us', language: 'en-US' },
    { identifier: 'english-india', language: 'en_IN' },
    { identifier: 'hindi', language: 'hi' },
  ];
  assert.equal(chooseVoice(voices, 'en').identifier, 'english-india');
  assert.equal(chooseVoice(voices, 'hi').identifier, 'hindi');
  assert.equal(chooseVoice(voices, 'te'), undefined);
});

test('speaks long Unicode answers in order and discards stale callbacks after stop or error', async (t) => {
  const speak = t.mock.fn();
  const stop = t.mock.fn(async () => {});
  const engine = { maxSpeechInputLength: 17, speak, stop,
    getAvailableVoicesAsync: async () => [{ identifier: 'dev-te', language: 'te-IN' }] };
  const player = createSpeech(engine);
  const text = 'నేల తేమ చూడండి. 🌾 నీటి అవసరం తెలుసుకోండి.';
  const expected = splitSpeech(text, 17);
  assert.ok(expected.length > 1 && expected.every((part) => part.length <= 17 && part.isWellFormed()));
  await player.start(13, text, 'te');
  assert.equal(speak.mock.callCount(), 1);
  speak.mock.calls[0].arguments[1].onDone();
  assert.equal(speak.mock.calls[1].arguments[0], expected[1]);
  await player.stop();
  speak.mock.calls[1].arguments[1].onDone();
  assert.equal(speak.mock.callCount(), 2);
  await player.start(13, text, 'te');
  speak.mock.calls[2].arguments[1].onError();
  speak.mock.calls[2].arguments[1].onDone();
  assert.equal(player.getSnapshot().status, 'error');
  assert.equal(speak.mock.callCount(), 3);
  await player.start(15, 'check soil', 'en');
  assert.equal(player.getSnapshot().status, 'noVoice');
});

test('keeps spoken advice and warnings while removing formatting syntax and link destinations', () => {
  assert.equal(spokenAnswer('## Soil\n\n- **Check first.**\n\n> Read [extension advice](https://example.org) and *ask locally*.'),
    'Soil\n\nCheck first.\nRead extension advice and ask locally.');
  for (const key of Object.keys(en).filter((key) => key.startsWith('voice'))) {
    assert.ok(en[key] && hi[key] && te[key], key);
  }
});
