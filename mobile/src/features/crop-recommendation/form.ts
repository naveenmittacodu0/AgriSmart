import { ApiError } from '../../api/client.ts';
import type { ApiFailure } from '../../api/client.ts';
import { recommendCrop } from '../../api/crop-recommendation.ts';
import type { CropRequest, CropResponse } from '../../api/crop-recommendation.ts';
import type { TranslationKey } from '../../i18n/en';

type Field = keyof CropRequest;
type FieldDefinition = { label: TranslationKey; min: number; max?: number; range: TranslationKey };

export const cropFields: Record<Field, FieldDefinition> = {
  N: { label: 'cropNitrogen', min: 0, range: 'cropNonnegative' },
  P: { label: 'cropPhosphorus', min: 0, range: 'cropNonnegative' },
  K: { label: 'cropPotassium', min: 0, range: 'cropNonnegative' },
  temperature: { label: 'cropTemperature', min: -50, max: 70, range: 'cropTemperatureRange' },
  humidity: { label: 'cropHumidity', min: 0, max: 100, range: 'cropHumidityRange' },
  ph: { label: 'cropPh', min: 0, max: 14, range: 'cropPhRange' },
  rainfall: { label: 'cropRainfall', min: 0, range: 'cropNonnegative' },
};

export const cropFieldOrder = ['N', 'P', 'K', 'temperature', 'humidity', 'ph', 'rainfall'] as const;
export type CropValues = Record<Field, string>;
export const emptyCropValues: CropValues = { N: '', P: '', K: '', temperature: '', humidity: '', ph: '', rainfall: '' };
type FieldError = 'required' | 'number' | 'range';

export function validateCropInput(values: CropValues) {
  const errors: Partial<Record<Field, FieldError>> = {};
  const input: CropRequest = { N: 0, P: 0, K: 0, temperature: 0, humidity: 0, ph: 0, rainfall: 0 };

  for (const field of cropFieldOrder) {
    const raw = values[field].trim().replace(/[०-९౦-౯]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code - (code >= 0x0c66 ? 0x0c66 : 0x0966));
    }).replace('−', '-').replace(',', '.');
    const value = Number(raw);
    const { min, max } = cropFields[field];

    if (!raw) errors[field] = 'required';
    else if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(value)) errors[field] = 'number';
    else if (value < min || (max !== undefined && value > max)) errors[field] = 'range';
    else input[field] = value;
  }

  return Object.keys(errors).length > 0 ? { valid: false, errors } as const : { valid: true, input } as const;
}

export type CropSubmission =
  | { state: 'idle' | 'invalid' | 'loading' }
  | { state: 'error'; failure: ApiFailure }
  | { state: 'success'; input: CropRequest; result: CropResponse };

export function createCropSubmission(predict = recommendCrop) {
  let active: AbortController | null = null;

  return {
    async submit(values: CropValues, update: (submission: CropSubmission) => void) {
      if (active) return;
      const validated = validateCropInput(values);
      if (!validated.valid) {
        update({ state: 'invalid' });
        return;
      }

      const controller = new AbortController();
      active = controller;
      update({ state: 'loading' });
      try {
        const result = await predict(validated.input, { signal: controller.signal });
        if (active === controller) update({ state: 'success', input: validated.input, result });
      } catch (error) {
        if (active !== controller) return;
        const failure: ApiFailure = error instanceof ApiError ? error.failure : { kind: 'network' };
        update(failure.kind === 'cancelled' ? { state: 'idle' } : { state: 'error', failure });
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
