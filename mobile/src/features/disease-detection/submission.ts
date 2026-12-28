import { ApiError } from '../../api/client.ts';
import type { ApiFailure } from '../../api/client.ts';
import { detectDisease } from '../../api/disease-detection.ts';
import type { DiseaseResponse, LeafUpload } from '../../api/disease-detection.ts';

export type DiseaseSubmission =
  | { state: 'idle' | 'loading' | 'cancelled' }
  | { state: 'error'; failure: ApiFailure; retryAt: number }
  | { state: 'success'; result: DiseaseResponse };

export function createDiseaseSubmission() {
  let active: AbortController | null = null;
  let retryAt = 0;

  return {
    async submit(image: LeafUpload, update: (next: DiseaseSubmission) => void) {
      if (active || Date.now() < retryAt) return;

      const controller = new AbortController();
      active = controller;
      update({ state: 'loading' });
      try {
        const result = await detectDisease(image, { signal: controller.signal });
        if (active === controller) update({ state: 'success', result });
      } catch (error) {
        if (active !== controller) return;
        const failure: ApiFailure = error instanceof ApiError ? error.failure : { kind: 'network' };
        const delay = failure.kind === 'http' ? failure.retryAfterMs : null;
        if (delay) retryAt = Math.min(Date.now() + delay, Number.MAX_SAFE_INTEGER);
        update(failure.kind === 'cancelled' ? { state: 'cancelled' } : { state: 'error', failure, retryAt });
      } finally {
        if (active === controller) active = null;
      }
    },
    cancel() {
      if (!active) return false;
      const controller = active;
      active = null;
      controller.abort();
      return true;
    },
  };
}
