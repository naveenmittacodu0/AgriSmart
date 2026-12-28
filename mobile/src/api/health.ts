import { createApiClient } from './client.ts';
import type { RequestOptions } from './client.ts';

export type HealthResponse = {
  status: 'ready' | 'degraded';
  crop_model: 'loaded' | 'unavailable';
  disease_model: 'loaded' | 'not_loaded';
};

export function isHealthResponse(value: unknown): value is HealthResponse {
  return typeof value === 'object' && value !== null
    && 'status' in value && (value.status === 'ready' || value.status === 'degraded')
    && 'crop_model' in value && (value.crop_model === 'loaded' || value.crop_model === 'unavailable')
    && 'disease_model' in value && (value.disease_model === 'loaded' || value.disease_model === 'not_loaded');
}

const api = createApiClient();

export function checkBackendHealth(options: RequestOptions = {}) {
  return api.get('/health', isHealthResponse, { timeoutMs: 5_000, ...options });
}
