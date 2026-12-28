import { createApiClient } from './client.ts';
import type { RequestOptions } from './client.ts';

export type CropRequest = {
  N: number;
  P: number;
  K: number;
  temperature: number;
  humidity: number;
  ph: number;
  rainfall: number;
};

export type CropScore = { crop: string; confidence: number };

export type CropResponse = {
  success: true;
  recommended_crop: string;
  confidence: number;
  top_recommendations: CropScore[];
};

function isCrop(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isCropScore(value: unknown): value is CropScore {
  return typeof value === 'object' && value !== null
    && 'crop' in value && isCrop(value.crop)
    && 'confidence' in value && isScore(value.confidence);
}

export function isCropResponse(value: unknown): value is CropResponse {
  return typeof value === 'object' && value !== null
    && 'success' in value && value.success === true
    && 'recommended_crop' in value && isCrop(value.recommended_crop)
    && 'confidence' in value && isScore(value.confidence)
    && 'top_recommendations' in value && Array.isArray(value.top_recommendations)
    && value.top_recommendations.length >= 1 && value.top_recommendations.length <= 3
    && value.top_recommendations.every(isCropScore);
}

const api = createApiClient();

export function recommendCrop(input: CropRequest, options: RequestOptions = {}) {
  return api.postJson('/recommend-crop', input, isCropResponse, options);
}
