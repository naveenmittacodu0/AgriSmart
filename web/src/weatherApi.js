import { apiUrl } from "./api";

const FARM_KEY = "agrismart.savedFarmLocation.v1";

export function getSavedFarmLocation() {
  try {
    const value = JSON.parse(localStorage.getItem(FARM_KEY) || "null");
    return value && Number.isFinite(value.latitude) && Number.isFinite(value.longitude) ? value : null;
  } catch { return null; }
}

export function saveFarmLocation(location) {
  localStorage.setItem(FARM_KEY, JSON.stringify({
    name: location.name,
    admin1: location.admin1 || "",
    country: location.country || "",
    source: location.source || "Open-Meteo",
    latitude: location.latitude,
    longitude: location.longitude,
  }));
}

export function removeSavedFarmLocation() {
  localStorage.removeItem(FARM_KEY);
}

export function getCurrentCoordinates() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser does not support location detection."));
    navigator.geolocation.getCurrentPosition(
      position => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      error => reject(new Error(error.code === 1 ? "Location permission was denied. Search for a town or choose a saved farm location instead." : error.code === 3 ? "Location detection timed out. Try again or search for a town." : "Could not determine your location. Search for a town instead.")),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    );
  });
}

async function jsonRequest(path, options) {
  const response = await fetch(apiUrl(path), options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || "The weather service is unavailable. Please try again.");
  return body;
}

export function findWeatherLocations(query) {
  return jsonRequest(`/weather/geocode?q=${encodeURIComponent(query)}`);
}

export function reverseGeocode(latitude, longitude) {
  return jsonRequest(`/weather/reverse-geocode?latitude=${latitude}&longitude=${longitude}`);
}

export function fetchWeatherAdvisory({ location, crop, growthStage, soilMoisture, soilPh }) {
  return jsonRequest("/weather-advisory", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      latitude: location.latitude,
      longitude: location.longitude,
      location_label: location.name ? [location.name, location.admin1, location.country].filter(Boolean).join(", ") : null,
      crop: crop || null,
      growth_stage: growthStage || null,
      soil_moisture: soilMoisture === "" || soilMoisture == null ? null : Number(soilMoisture),
      soil_ph: soilPh === "" || soilPh == null ? null : Number(soilPh),
    }),
  });
}

export function weatherDescription(code) {
  if (code === 0) return "Clear";
  if ([1, 2].includes(code)) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55, 56, 57].includes(code)) return "Drizzle";
  if ([61, 63, 65, 66, 67].includes(code)) return "Rain";
  if ([71, 73, 75, 77].includes(code)) return "Snow";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([85, 86].includes(code)) return "Snow showers";
  if ([95, 96, 99].includes(code)) return "Thunderstorm";
  return "Conditions unavailable";
}

export function weatherSymbol(code) {
  if (code === 0) return "☀";
  if ([1, 2].includes(code)) return "⛅";
  if (code === 3) return "☁";
  if ([45, 48].includes(code)) return "〰";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄";
  if ([95, 96, 99].includes(code)) return "⛈";
  return "☁";
}

export function formatWeatherDay(date) {
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function formatWeatherHour(dateTime) {
  return new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", timeZone: "UTC" }).format(new Date(`${dateTime}:00Z`));
}
