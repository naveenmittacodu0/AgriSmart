import { ApiError, createApiClient } from './client.ts';
import type { RequestOptions } from './client.ts';

export type LeafUploadSource =
  | { blob: Blob; readBytes?: never }
  | { readBytes: () => Promise<Uint8Array>; blob?: never };

export type LeafUpload = LeafUploadSource & {
  name: string;
  type: 'image/jpeg' | 'image/png' | 'image/webp';
};

export type DiseaseScore = { disease: string; confidence: number };
export type DiseaseResponse = {
  success: true;
  predicted_disease: string;
  confidence: number;
  top_predictions: [DiseaseScore, DiseaseScore, DiseaseScore];
};

export const diseaseTimeoutMs = 90_000;

function isLabel(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isConfidence(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isDiseaseScore(value: unknown): value is DiseaseScore {
  return typeof value === 'object' && value !== null
    && 'disease' in value && isLabel(value.disease)
    && 'confidence' in value && isConfidence(value.confidence);
}

export function isDiseaseResponse(value: unknown): value is DiseaseResponse {
  return typeof value === 'object' && value !== null
    && 'success' in value && value.success === true
    && 'predicted_disease' in value && isLabel(value.predicted_disease)
    && 'confidence' in value && isConfidence(value.confidence)
    && 'top_predictions' in value && Array.isArray(value.top_predictions)
    && value.top_predictions.length === 3 && value.top_predictions.every(isDiseaseScore)
    && value.top_predictions[0].disease === value.predicted_disease
    && value.top_predictions[0].confidence === value.confidence;
}

const api = createApiClient();

export function detectDisease({ name, type, blob, readBytes }: LeafUpload, options: RequestOptions = {}) {
  const form = new FormData();
  if (blob) {
    form.append('file', blob.type === type ? blob : blob.slice(0, blob.size, type), name);
  } else {
    // Expo SDK 58's fetch accepts file-like parts with bytes(), but rejects RN URI parts.
    const file = {
      name,
      type,
      async bytes() {
        try {
          const bytes = await readBytes();
          if (bytes.byteLength > 0) return bytes;
        } catch {
          // The OS can remove the picker's cached file between preview and upload.
        }
        throw new ApiError({ kind: 'upload_file' });
      },
    };
    // The DOM declaration only describes browser Blob parts.
    form.append('file', file as unknown as Blob);
  }
  return api.postForm('/detect-disease', form, isDiseaseResponse, { timeoutMs: diseaseTimeoutMs, ...options });
}
