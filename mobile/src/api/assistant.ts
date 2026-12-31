import { ApiError, createApiClient } from './client.ts';
import type { ApiFailure, RequestOptions } from './client.ts';
import { apiErrorMessage } from './error-message.ts';
import type { TranslationKey } from '../i18n/en';
import { assistantTechnologies } from './assistant-technologies.ts';

const answerLanguages = { en: 'English', te: 'Telugu', hi: 'Hindi' } as const;
export type AnswerLanguage = keyof typeof answerLanguages;
export type AssistantRequest = { question: string };
export type AssistantResponse = { success: true; answer: string; model: string; provider: 'Groq' };

const maximumQuestionLength = 2000;
const assistantTimeoutMs = 32_000;
const api = createApiClient();

function languageInstruction(language: AnswerLanguage) {
  return `Please answer in ${answerLanguages[language]}.\n\n`;
}

export function assistantDraftLimit(language: AnswerLanguage) {
  return maximumQuestionLength - languageInstruction(language).length;
}

export function buildAssistantRequest(draft: string, language: AnswerLanguage) {
  const question = draft.trim();
  const length = Array.from(question).length;
  if (length < 3) return { error: 'questionShort' } as const;
  if (length > assistantDraftLimit(language)) return { error: 'assistantQuestionLong' } as const;
  return { input: { question: `${languageInstruction(language)}${question}` } } as const;
}

export function isAssistantResponse(value: unknown): value is AssistantResponse {
  return typeof value === 'object' && value !== null
    && 'success' in value && value.success === true
    && 'answer' in value && typeof value.answer === 'string' && !!value.answer.trim()
    && 'model' in value && typeof value.model === 'string' && !!value.model.trim()
    && 'provider' in value && value.provider === 'Groq';
}

export function askAssistant(input: AssistantRequest, options: RequestOptions = {}) {
  const length = Array.from(input.question).length;
  if (length > maximumQuestionLength || Array.from(input.question.trim()).length < 3) {
    return Promise.reject(new ApiError({ kind: 'http', status: 422, detailKind: 'validation', retryAfterMs: null }));
  }
  return api.postJson('/assistant', input, isAssistantResponse, { timeoutMs: assistantTimeoutMs, ...options }).then((response) => {
    assistantTechnologies.report('answers', response);
    return response;
  });
}

export function assistantErrorMessage(failure: ApiFailure): TranslationKey | null {
  if (failure.kind === 'http') {
    if (failure.status === 401 || failure.status === 403) return 'assistantAccessError';
    if (failure.status === 502) return 'assistantProviderError';
    if (failure.status === 503) return 'assistantBusy';
  }
  return apiErrorMessage(failure);
}
