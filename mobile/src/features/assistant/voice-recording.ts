import { buildAssistantRequest } from '../../api/assistant.ts';
import type { AnswerLanguage } from '../../api/assistant.ts';
import { ApiError } from '../../api/client.ts';
import { maxVoiceBytes, transcribeVoice, transcriptionErrorMessage } from '../../api/transcription.ts';
import type { VoiceClip } from '../../api/transcription.ts';
import type { TranslationKey } from '../../i18n/en';

type Phase = 'idle' | 'starting' | 'recording' | 'finishing' | 'ready' | 'uploading' | 'review';
type Snapshot = {
  phase: Phase; language: AnswerLanguage; clip: VoiceClip | null; text: string;
  error: TranslationKey | null; retryAt: number;
};
type RecordingDevice = {
  start: (isCurrent: () => boolean) => Promise<'started' | 'denied' | 'settings' | 'cancelled'>;
  finish: (automaticUri?: string) => Promise<VoiceClip | null>;
  delete: (clip: VoiceClip) => void;
};

const initial: Snapshot = { phase: 'idle', language: 'en', clip: null, text: '', error: null, retryAt: 0 };

export function createVoiceRecording(device: RecordingDevice, send = transcribeVoice, now = Date.now) {
  let state = initial;
  let version = 0;
  let upload: AbortController | null = null;
  const listeners = new Set<() => void>();

  function update(change: Partial<Snapshot>) {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  }

  function idle(error: TranslationKey | null = null) {
    update({ phase: 'idle', clip: null, text: '', error });
  }

  async function finish(keep: boolean, automaticUri?: string, error: TranslationKey | null = null) {
    if (state.phase !== 'recording') return;
    const current = ++version;
    update({ phase: 'finishing' });
    let clip: VoiceClip | null = null;
    try {
      clip = await device.finish(automaticUri);
    } catch {
      error ??= keep ? 'voiceRecordFailed' : null;
    }
    if (version !== current || !keep || error || !clip || clip.size < 12 || clip.size > maxVoiceBytes) {
      if (clip) device.delete(clip);
      idle(version !== current || !keep && !error ? null
        : error ?? (clip && clip.size > maxVoiceBytes ? 'voiceTooLarge' : 'voiceInvalidClip'));
      return;
    }
    update({ phase: 'ready', clip, error: null });
  }

  function cancelUpload() {
    const active = upload;
    upload = null;
    active?.abort();
    if (active && state.phase === 'uploading') update({ phase: 'ready', error: null });
  }

  function clear() {
    ++version;
    cancelUpload();
    if (state.phase === 'recording') return finish(false);
    if (state.phase === 'starting' || state.phase === 'finishing') {
      update({ phase: 'finishing' });
      return;
    }
    if (state.clip) device.delete(state.clip);
    idle();
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async start(language: AnswerLanguage) {
      if (state.phase !== 'idle') return;
      const current = ++version;
      const isCurrent = () => version === current;
      update({ phase: 'starting', language, error: null });
      try {
        const result = await device.start(isCurrent);
        if (!isCurrent() && result === 'started') {
          const clip = await device.finish();
          if (clip) device.delete(clip);
        }
        if (isCurrent() && result === 'started') update({ phase: 'recording' });
        else idle(isCurrent() && result === 'settings' ? 'voicePermissionSettings'
          : isCurrent() && result === 'denied' ? 'voicePermission' : null);
      } catch {
        idle(isCurrent() ? 'voiceRecordFailed' : null);
      }
    },
    finish: (automaticUri?: string) => finish(true, automaticUri),
    recordingFailed: (automaticUri?: string) => finish(false, automaticUri, 'voiceRecordFailed'),
    clear,
    cancelUpload,
    async transcribe() {
      const { phase, clip, retryAt, language } = state;
      if (phase !== 'ready' || !clip || retryAt > now()) return;
      const controller = new AbortController();
      upload = controller;
      update({ phase: 'uploading', error: null });
      try {
        const result = await send(clip, language, { signal: controller.signal });
        if (upload !== controller) return;
        upload = null;
        const text = result.text.trim();
        if (!/[\p{L}\p{N}]/u.test(text)) update({ phase: 'ready', error: 'voiceNoSpeech' });
        else update({ phase: 'review', text });
      } catch (cause) {
        if (upload !== controller) return;
        upload = null;
        const failure = cause instanceof ApiError ? cause.failure : { kind: 'network' } as const;
        const next = failure.kind === 'http' && failure.retryAfterMs
          ? Math.min(Number.MAX_SAFE_INTEGER, now() + failure.retryAfterMs) : retryAt;
        update({ phase: 'ready', error: transcriptionErrorMessage(failure), retryAt: next });
      }
    },
    edit(text: string) {
      if (state.phase === 'review') update({ text });
    },
    confirm(sendQuestion: (text: string, language: AnswerLanguage) => unknown) {
      if (state.phase !== 'review' || !buildAssistantRequest(state.text, state.language).input) return false;
      if (!sendQuestion(state.text.trim(), state.language)) return false;
      clear();
      return true;
    },
  };
}
