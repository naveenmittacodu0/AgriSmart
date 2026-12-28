import { apiConfiguration } from '../config/api.ts';

export type ApiFailure =
  | { kind: 'configuration' | 'network' | 'timeout' | 'cancelled' | 'unexpected_response' | 'upload_file' }
  | { kind: 'http'; status: number; detailKind: 'message' | 'validation' | null; retryAfterMs: number | null };

export class ApiError extends Error {
  readonly failure: ApiFailure;

  constructor(failure: ApiFailure) {
    super(failure.kind === 'http' ? `HTTP ${failure.status}` : failure.kind);
    this.name = 'ApiError';
    this.failure = failure;
  }
}

export type RequestOptions = { signal?: AbortSignal; timeoutMs?: number };

type RequestBody = { json: object } | { form: FormData };
type Decoder<T> = (value: unknown) => value is T;
type ApiPath = `/${string}`;

function detailKind(value: unknown) {
  if (typeof value !== 'object' || value === null || !('detail' in value)) return null;
  if (typeof value.detail === 'string') return 'message';
  return Array.isArray(value.detail) ? 'validation' : null;
}

function retryAfterMs(value: string | null): number | null {
  const raw = value?.trim();
  if (!raw) return null;
  const delay = /^\d+$/.test(raw)
    ? Number(raw) * 1000
    : /^[a-z]{3},\s/i.test(raw) ? Date.parse(raw) - Date.now() : NaN;
  return Number.isSafeInteger(delay) ? Math.max(0, delay) : null;
}

export function createApiClient(configuration = apiConfiguration) {
  async function request<T>(path: ApiPath, decode: Decoder<T>, options: RequestOptions, body?: RequestBody): Promise<T> {
    const { baseUrl } = configuration;
    if (!baseUrl) throw new ApiError({ kind: 'configuration' });

    const { signal, timeoutMs = 10_000 } = options;
    if (signal?.aborted) throw new ApiError({ kind: 'cancelled' });
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
      throw new ApiError({ kind: 'configuration' });
    }

    const controller = new AbortController();
    let interrupt: (error: ApiError) => void = () => {};
    const interrupted = new Promise<never>((_, reject) => { interrupt = reject; });
    function abort(kind: 'cancelled' | 'timeout') {
      interrupt(new ApiError({ kind }));
      controller.abort();
    }
    const cancel = () => abort('cancelled');
    signal?.addEventListener('abort', cancel);
    const timer = setTimeout(() => abort('timeout'), timeoutMs);

    async function send() {
      const headers: Record<string, string> = { Accept: 'application/json' };
      let payload: string | FormData | undefined;
      if (body && 'json' in body) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body.json);
      } else if (body) {
        // Native fetch supplies the multipart boundary.
        payload = body.form;
      }

      const response = await fetch(`${baseUrl}${path}`, {
        method: body ? 'POST' : 'GET', headers, body: payload, signal: controller.signal,
      });
      const text = await response.text();
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        if (response.ok) throw new ApiError({ kind: 'unexpected_response' });
      }

      if (!response.ok) {
        throw new ApiError({
          kind: 'http', status: response.status, detailKind: detailKind(value),
          retryAfterMs: retryAfterMs(response.headers.get('Retry-After')),
        });
      }
      if (!decode(value)) throw new ApiError({ kind: 'unexpected_response' });
      return value;
    }

    try {
      return await Promise.race([interrupted, send()]);
    } catch (error) {
      throw error instanceof ApiError ? error : new ApiError({ kind: 'network' });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  return {
    get: <T>(path: ApiPath, decode: Decoder<T>, options: RequestOptions = {}) => request(path, decode, options),
    postJson: <T>(path: ApiPath, json: object, decode: Decoder<T>, options: RequestOptions = {}) =>
      request(path, decode, options, { json }),
    postForm: <T>(path: ApiPath, form: FormData, decode: Decoder<T>, options: RequestOptions = {}) =>
      request(path, decode, options, { form }),
  };
}
