import type { WeatherLocation } from '../../api/weather.ts';
import { forecastTtlMs, locationLabel } from '../weather/state.ts';
import type { WeatherSnapshot } from '../weather/state.ts';

export type WeatherOffer = { state: 'missing' | 'stale' | 'unusable' }
  | { state: 'fresh'; key: string; place: string; observedAt: string; updatedAt: number; temperature: number; humidity: number };

export function irrigationWeather(location: WeatherLocation | null, snapshot: WeatherSnapshot | null, hasError: boolean, now: number): WeatherOffer {
  if (!location || !snapshot) return { state: 'missing' };
  const { forecast } = snapshot;
  const updatedAt = Date.parse(forecast.updated_at);
  if (snapshot.fromDevice || hasError || forecast.cache === 'stale' || now - updatedAt >= forecastTtlMs) return { state: 'stale' };

  const { temperature_2m: temperature, relative_humidity_2m: humidity, time } = forecast.current;
  if (!Number.isFinite(updatedAt) || updatedAt > now || !time || forecast.units.current.temperature_2m !== '°C'
    || forecast.units.current.relative_humidity_2m !== '%' || typeof temperature !== 'number' || !Number.isFinite(temperature)
    || temperature < -50 || temperature > 70 || typeof humidity !== 'number' || !Number.isFinite(humidity)
    || humidity < 0 || humidity > 100) return { state: 'unusable' };

  const place = locationLabel(location) || `${location.latitude.toFixed(3)}, ${location.longitude.toFixed(3)}`;
  const key = JSON.stringify([location.latitude, location.longitude, place, forecast.updated_at, time, temperature, humidity]);
  return { state: 'fresh', key, place, observedAt: time, updatedAt, temperature, humidity };
}

export function isCurrentWeatherImport(key: string, offer: WeatherOffer, now = Date.now()) {
  return offer.state === 'fresh' && offer.key === key && now - offer.updatedAt < forecastTtlMs;
}
