import type { AnswerLanguage } from './assistant.ts';
import { assistantTechnologies } from './assistant-technologies.ts';
import { ApiError, createApiClient } from './client.ts';
import type { ApiFailure, RequestOptions } from './client.ts';
import { apiErrorMessage } from './error-message.ts';
import type { TranslationKey } from '../i18n/en';

export const maxVoiceBytes = 2 * 1024 * 1024;
export const voiceTimeoutMs = 40_000;
export type VoiceClip = { uri: string; size: number; readBytes: () => Promise<Uint8Array> };
export type Transcription = {
  success: true; text: string; language: AnswerLanguage; model: string; provider: 'Groq';
};

export function isRecordingHeader(bytes: Uint8Array) {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp';
}

export function isTranscription(value: unknown, language: AnswerLanguage): value is Transcription {
  return typeof value === 'object' && value !== null
    && 'success' in value && value.success === true
    && 'text' in value && typeof value.text === 'string' && /[\p{L}\p{N}]/u.test(value.text)
    && Array.from(value.text.trim()).length <= 2000
    && 'language' in value && value.language === language
    && 'model' in value && typeof value.model === 'string' && !!value.model.trim()
    && 'provider' in value && value.provider === 'Groq';
}

const api = createApiClient();

export async function transcribeVoice(clip: VoiceClip, language: AnswerLanguage, options: RequestOptions = {}) {
  if (!Number.isSafeInteger(clip.size) || clip.size < 12 || clip.size > maxVoiceBytes) {
    throw new ApiError({ kind: 'upload_file' });
  }
  const file = {
    name: 'recording.m4a',
    type: 'audio/mp4',
    async bytes() {
      try {
        const bytes = await clip.readBytes();
        if (bytes.byteLength === clip.size && isRecordingHeader(bytes)) return bytes;
      } catch {
        // A cached file can disappear before native fetch reads the part.
      }
      throw new ApiError({ kind: 'upload_file' });
    },
  };
  const form = new FormData();
  form.append('language', language);
  // SDK 58 fetch resolves bytes() from file-backed multipart parts.
  form.append('file', file as unknown as Blob);
  const response = await api.postForm('/assistant/transcribe', form,
    (value): value is Transcription => isTranscription(value, language), { timeoutMs: voiceTimeoutMs, ...options });
  assistantTechnologies.report('transcription', response);
  return response;
}

export function transcriptionErrorMessage(failure: ApiFailure): TranslationKey | null {
  if (failure.kind === 'upload_file') return 'voiceInvalidClip';
  if (failure.kind === 'http') {
    switch (failure.status) {
      case 400:
      case 415: return 'voiceInvalidClip';
      case 413: return 'voiceTooLarge';
      case 422: return 'voiceNoSpeech';
      case 429: return 'voiceQuota';
      case 503: return 'voiceUnavailable';
      case 504: return 'apiTimeout';
    }
  }
  return apiErrorMessage(failure);
}
