import type { TranslationKey } from '../i18n/en';
import type { ApiFailure } from './client';

const statusMessages: Partial<Record<number, TranslationKey>> = {
  400: 'apiBadRequest',
  408: 'apiTimeout',
  413: 'apiTooLarge',
  415: 'apiUnsupportedFormat',
  422: 'apiValidation',
  429: 'apiRateLimit',
  500: 'apiServerError',
  502: 'apiUpstreamError',
  503: 'apiServerBusy',
};

export function apiErrorMessage(failure: ApiFailure): TranslationKey | null {
  switch (failure.kind) {
    case 'configuration': return 'connectionInvalid';
    case 'network': return 'apiNetwork';
    case 'upload_file': return 'scanInvalidImage';
    case 'timeout': return 'apiTimeout';
    case 'cancelled': return null;
    case 'unexpected_response': return 'apiUnexpected';
    case 'http': return statusMessages[failure.status] ?? 'apiHttpError';
  }
}
