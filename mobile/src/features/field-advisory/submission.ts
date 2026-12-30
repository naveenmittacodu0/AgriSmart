import { ApiError } from '../../api/client.ts';
import type { ApiFailure, RequestOptions } from '../../api/client.ts';

export type Submission<Input, Result> =
  | { state: 'idle' | 'loading' | 'cancelled' }
  | { state: 'error'; failure: ApiFailure }
  | { state: 'success'; input: Input; result: Result };

export function createFieldSubmission<Input, Result>(send: (input: Input, options?: RequestOptions) => Promise<Result>, now = Date.now) {
  let active: AbortController | null = null;
  let retryAt = 0;

  return {
    retryAt: () => retryAt,
    async submit(input: Input, update: (state: Submission<Input, Result>) => void) {
      if (active || retryAt > now()) return;
      const controller = new AbortController();
      active = controller;
      update({ state: 'loading' });
      try {
        const result = await send(input, { signal: controller.signal });
        if (active === controller) update({ state: 'success', input, result });
      } catch (error) {
        if (active !== controller) return;
        const failure = error instanceof ApiError ? error.failure : { kind: 'network' } as const;
        if (failure.kind === 'http' && failure.retryAfterMs) {
          retryAt = Math.min(Number.MAX_SAFE_INTEGER, now() + failure.retryAfterMs);
        }
        update(failure.kind === 'cancelled' ? { state: 'cancelled' } : { state: 'error', failure });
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
