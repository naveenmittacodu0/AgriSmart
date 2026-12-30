import { createApiClient } from './client.ts';
import type { RequestOptions } from './client.ts';

export const npkUnit = 'kg/ha';
const nutrients = ['Nitrogen', 'Phosphorus', 'Potassium'] as const;
type Nutrient = typeof nutrients[number];

export type FertilizerInput = { crop: string; nitrogen: number; phosphorus: number; potassium: number; ph: number };
export type IrrigationInput = { crop: string; temperature: number; humidity: number; rainfall_mm_7d: number; soil_moisture: number };

type AdvisoryResponse = { success: true; crop: string; note: string };
export type FertilizerResponse = AdvisoryResponse & {
  npk_unit: typeof npkUnit;
  nutrient_status: Record<Nutrient, 'Low' | 'Adequate'>;
  deficiencies: Nutrient[];
  soil_ph: number;
  soil_ph_status: 'Acidic' | 'Near neutral' | 'Alkaline';
  fertilizer_suggestions: string[];
};
export type IrrigationResponse = AdvisoryResponse & {
  status: 'Consider irrigation' | 'Monitor' | 'No immediate signal';
  recommendation: string;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isFertilizerResponse(value: unknown): value is FertilizerResponse {
  if (!record(value) || value.success !== true || !text(value.crop) || !text(value.note)
    || value.npk_unit !== npkUnit || typeof value.soil_ph !== 'number' || !Number.isFinite(value.soil_ph)
    || value.soil_ph < 0 || value.soil_ph > 14
    || (value.soil_ph_status !== 'Acidic' && value.soil_ph_status !== 'Near neutral' && value.soil_ph_status !== 'Alkaline')
    || !Array.isArray(value.fertilizer_suggestions) || !value.fertilizer_suggestions.length
    || !value.fertilizer_suggestions.every(text)) return false;

  const { nutrient_status: status, deficiencies } = value;
  return record(status) && Array.isArray(deficiencies) && new Set(deficiencies).size === deficiencies.length
    && deficiencies.every((item) => nutrients.includes(item))
    && nutrients.every((name) => status[name] === (deficiencies.includes(name) ? 'Low' : 'Adequate'));
}

export function isIrrigationResponse(value: unknown): value is IrrigationResponse {
  return record(value) && value.success === true && text(value.crop) && text(value.note)
    && (value.status === 'Consider irrigation' || value.status === 'Monitor' || value.status === 'No immediate signal')
    && text(value.recommendation);
}

export const fertilizerView = ({ soil_ph, npk_unit, note }: FertilizerResponse) => ({ soil_ph, npk_unit, note });

const api = createApiClient();

export function fetchFertilizerAdvice(input: FertilizerInput, options: RequestOptions = {}) {
  return api.postJson('/fertilizer-advice', input,
    (value): value is FertilizerResponse => isFertilizerResponse(value) && value.crop === input.crop && value.soil_ph === input.ph,
    options);
}

export function fetchIrrigationAdvice(input: IrrigationInput, options: RequestOptions = {}) {
  return api.postJson('/irrigation-advice', input,
    (value): value is IrrigationResponse => isIrrigationResponse(value) && value.crop === input.crop.trim(), options);
}
