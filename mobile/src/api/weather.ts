import { ApiError, createApiClient } from './client.ts';
import type { RequestOptions } from './client.ts';

export type Coordinates = { latitude: number; longitude: number };
export type WeatherLocation = Coordinates & {
  name: string | null;
  village?: string | null;
  town?: string | null;
  locality?: string | null;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  admin1?: string | null;
  country?: string | null;
  timezone?: string | null;
  source: 'Open-Meteo' | 'OpenStreetMap' | 'coordinates';
};

type ReverseLocation = WeatherLocation & { lookup_status?: 'resolved' | 'not_found' | 'provider_unavailable' };

type Measurements<Key extends string> = Partial<Record<Key, number | null>>;
type Series<Key extends string> = Partial<Record<Key, (number | null)[]>>;
type CurrentKey = 'temperature_2m' | 'relative_humidity_2m' | 'precipitation' | 'wind_speed_10m' | 'weather_code';
type DailyKey = 'temperature_2m_max' | 'temperature_2m_min' | 'precipitation_probability_max' | 'precipitation_sum'
  | 'wind_speed_10m_max' | 'weather_code';

export type WeatherResponse = Coordinates & {
  timezone?: string | null;
  current: Measurements<CurrentKey> & { time?: string | null };
  hourly: Series<'precipitation_probability'> & { time: string[] };
  daily: Series<DailyKey> & { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[] };
  units: Record<'current' | 'hourly' | 'daily', Record<string, string>>;
  updated_at: string;
  source: 'Open-Meteo';
  cache: 'live' | 'fresh' | 'stale';
};

export type AdvisoryInput = Coordinates & {
  location_label?: string;
  crop?: string;
  growth_stage?: string;
  soil_moisture?: number;
  soil_ph?: number;
};

export type AdvisoryResponse = {
  location: Coordinates & { label: string };
  weather: WeatherResponse;
  advisory: {
    alerts: { level: 'watch' | 'info'; topic: string; message: string }[];
    tips: string[];
    suitability: { crop: string | null; growth_stage: string | null; assessment: string;
      heat_days_35c_or_more: number; cold_nights_below_5c: number; note: string };
    soil_context: { soil_moisture_percent: number | null; soil_ph: number | null; note: string };
    risk_note: string;
  };
};

const api = createApiClient();
const timeouts = { search: 11_000, forecast: 16_000, advisory: 18_000 };
const currentKeys = ['temperature_2m', 'relative_humidity_2m', 'precipitation', 'wind_speed_10m', 'weather_code'] as const;
const dailyKeys = ['precipitation_probability_max', 'precipitation_sum', 'wind_speed_10m_max', 'weather_code'] as const;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function optionalText(value: unknown) {
  return value == null || typeof value === 'string';
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function validMeasurement(value: unknown) {
  return value === null || finite(value);
}

export function validCoordinates(value: unknown): value is Coordinates {
  return record(value) && finite(value.latitude) && Math.abs(value.latitude) <= 90
    && finite(value.longitude) && Math.abs(value.longitude) <= 180;
}

export function isWeatherLocation(value: unknown): value is WeatherLocation {
  return record(value) && (value.source === 'coordinates' ? value.name === null
    : (value.source === 'Open-Meteo' || value.source === 'OpenStreetMap') && text(value.name))
    && ['village', 'town', 'locality', 'city', 'district', 'state', 'admin1', 'country', 'timezone']
      .every((key) => optionalText(value[key])) && validCoordinates(value);
}

function isReverseLocation(value: unknown): value is ReverseLocation {
  if (!record(value) || !isWeatherLocation(value)) return false;
  const status = 'lookup_status' in value ? value.lookup_status : undefined;
  return value.source === 'OpenStreetMap' ? status === undefined || status === 'resolved'
    : value.source === 'coordinates' && (status === undefined || status === 'not_found' || status === 'provider_unavailable');
}

function isSearchResponse(value: unknown): value is { results: WeatherLocation[] } {
  return record(value) && Array.isArray(value.results) && value.results.length <= 5
    && value.results.every((location: unknown) => isWeatherLocation(location) && location.source === 'Open-Meteo');
}

function localTime(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}Z`));
}

function day(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
}

function series(value: unknown, size: number) {
  return Array.isArray(value) && value.length === size && value.every(validMeasurement);
}

function validUnits(value: unknown) {
  return record(value) && Object.values(value).every((unit) => typeof unit === 'string');
}

export function isWeatherResponse(value: unknown): value is WeatherResponse {
  if (!record(value)) return false;
  const { current, hourly, daily, units, updated_at, cache } = value;
  if (!record(current) || !record(hourly) || !record(daily) || !record(units)) return false;
  const hours = hourly.time;
  const days = daily.time;

  return value.source === 'Open-Meteo' && optionalText(value.timezone) && validCoordinates(value)
    && (cache === 'live' || cache === 'fresh' || cache === 'stale')
    && text(updated_at) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(updated_at) && Number.isFinite(Date.parse(updated_at))
    && (current.time == null || localTime(current.time))
    && currentKeys.every((key) => current[key] === undefined || validMeasurement(current[key]))
    && Array.isArray(hours) && hours.every(localTime)
    && (hourly.precipitation_probability === undefined || series(hourly.precipitation_probability, hours.length))
    && Array.isArray(days) && days.every(day)
    && series(daily.temperature_2m_max, days.length) && series(daily.temperature_2m_min, days.length)
    && dailyKeys.every((key) => daily[key] === undefined || series(daily[key], days.length))
    && validUnits(units.current) && validUnits(units.hourly) && validUnits(units.daily);
}

function count(value: unknown) {
  return finite(value) && Number.isSafeInteger(value) && value >= 0;
}

export function isAdvisoryResponse(value: unknown): value is AdvisoryResponse {
  if (!record(value) || !record(value.location) || !text(value.location.label) || !validCoordinates(value.location)
    || !isWeatherResponse(value.weather) || !record(value.advisory)) return false;
  const { alerts, tips, suitability, soil_context, risk_note } = value.advisory;

  return Array.isArray(alerts) && alerts.every((alert: unknown) => record(alert)
    && (alert.level === 'info' || alert.level === 'watch') && text(alert.topic) && text(alert.message))
    && Array.isArray(tips) && tips.every(text) && text(risk_note)
    && record(suitability) && (suitability.crop === null || text(suitability.crop))
    && (suitability.growth_stage === null || typeof suitability.growth_stage === 'string')
    && text(suitability.assessment) && text(suitability.note)
    && count(suitability.heat_days_35c_or_more) && count(suitability.cold_nights_below_5c)
    && record(soil_context) && validMeasurement(soil_context.soil_moisture_percent)
    && validMeasurement(soil_context.soil_ph) && text(soil_context.note);
}

export async function searchWeatherLocations(query: string, options: RequestOptions = {}) {
  const q = query.trim();
  if (q.length < 2 || q.length > 100) throw new ApiError({ kind: 'configuration' });
  const response = await api.get(`/weather/geocode?q=${encodeURIComponent(q)}`, isSearchResponse,
    { timeoutMs: timeouts.search, ...options });
  return response.results;
}

export async function fetchWeather(location: Coordinates, options: RequestOptions = {}) {
  if (!validCoordinates(location)) throw new ApiError({ kind: 'configuration' });
  const { latitude, longitude } = location;
  return api.get(`/weather?latitude=${latitude}&longitude=${longitude}`, isWeatherResponse,
    { timeoutMs: timeouts.forecast, ...options });
}

export async function reverseWeatherLocation(location: Coordinates, options: RequestOptions = {}) {
  if (!validCoordinates(location)) throw new ApiError({ kind: 'configuration' });
  const { latitude, longitude } = location;
  return api.get(`/weather/reverse-geocode?latitude=${latitude}&longitude=${longitude}`, isReverseLocation,
    { timeoutMs: timeouts.search, ...options });
}

export async function fetchWeatherAdvisory(input: AdvisoryInput, options: RequestOptions = {}) {
  if (!validCoordinates(input)) throw new ApiError({ kind: 'configuration' });
  return api.postJson('/weather-advisory', input, isAdvisoryResponse, { timeoutMs: timeouts.advisory, ...options });
}
