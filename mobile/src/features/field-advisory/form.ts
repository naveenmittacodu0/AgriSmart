import { npkUnit } from '../../api/field-advisory.ts';
import { readDecimal } from '../../components/decimal-input.ts';
import { cropIdentifiers } from '../../i18n/crop-names.ts';
import type { TranslationKey } from '../../i18n/en';

export type Field<Key extends string> = {
  key: Key;
  label: TranslationKey;
  range: TranslationKey;
  min: number;
  max?: number;
  unit?: string;
};

export const soilFields = [
  { key: 'nitrogen', label: 'cropNitrogen', range: 'cropNonnegative', min: 0, unit: npkUnit },
  { key: 'phosphorus', label: 'cropPhosphorus', range: 'cropNonnegative', min: 0, unit: npkUnit },
  { key: 'potassium', label: 'cropPotassium', range: 'cropNonnegative', min: 0, unit: npkUnit },
  { key: 'ph', label: 'cropPh', range: 'cropPhRange', min: 0, max: 14 },
] as const satisfies readonly Field<string>[];

export const irrigationFields = [
  { key: 'soil_moisture', label: 'fieldMoisture', range: 'fieldMoistureRequired', min: 0, max: 100 },
  { key: 'rainfall_mm_7d', label: 'fieldRainfall', range: 'fieldRainfallRange', min: 0, max: 2000 },
  { key: 'temperature', label: 'cropTemperature', range: 'cropTemperatureRange', min: -50, max: 70 },
  { key: 'humidity', label: 'cropHumidity', range: 'cropHumidityRange', min: 0, max: 100 },
] as const satisfies readonly Field<string>[];

export type FieldInput<Key extends string> = { crop: string } & Record<Key, number>;
export type FieldValues<Key extends string> = Partial<Record<Key, string>>;

export function validateFieldInput<Key extends string>(fields: readonly Field<Key>[], values: FieldValues<Key>, crop: string, unit?: string) {
  const errors: Partial<Record<Key, TranslationKey>> = {};
  const numbers = {} as Record<Key, number>;
  for (const { key, min, max, range } of fields) {
    const parsed = readDecimal(values[key] ?? '', min, max);
    if (parsed.error === 'required') errors[key] = key === 'soil_moisture' ? 'fieldMoistureRequired' : 'cropRequired';
    else if (parsed.error === 'number') errors[key] = 'cropInvalidNumber';
    else if (parsed.error === 'range') errors[key] = key === 'soil_moisture' ? 'cropHumidityRange' : range;
    else numbers[key] = parsed.value;
  }
  const cropError = !cropIdentifiers.includes(crop);
  const unitError = fields.some((field) => field.unit === npkUnit) && unit !== npkUnit;
  if (cropError || unitError || Object.keys(errors).length) return { valid: false, errors, cropError, unitError } as const;
  return { valid: true, input: { ...numbers, crop } } as const;
}
