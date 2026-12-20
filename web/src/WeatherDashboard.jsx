import { useEffect, useState } from "react";
import { fetchWeatherAdvisory, formatWeatherDay, getCurrentCoordinates, getSavedFarmLocation, reverseGeocode, weatherDescription, weatherSymbol } from "./weatherApi";

export default function WeatherDashboard({ onOpenWeather }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getSavedFarmLocation()));
  const [error, setError] = useState("");

  async function refresh(place) {
    setLoading(true); setError("");
    try { const response = await fetchWeatherAdvisory({ location: place }); setData(response); }
    catch (err) { setError(err.message || "Weather service unavailable."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    const saved = getSavedFarmLocation();
    if (saved) fetchWeatherAdvisory({ location: saved }).then(setData).catch(err => setError(err.message || "Weather service unavailable.")).finally(() => setLoading(false));
  }, []);

  async function detect() {
    setLoading(true); setError("");
    try {
      const coordinates = await getCurrentCoordinates();
      await refresh(await reverseGeocode(coordinates.latitude, coordinates.longitude));
    } catch (err) { setLoading(false); setError(err.message); }
  }

  const weather = data?.weather;
  return <section className="dashboard-weather" aria-label="Local weather and farm alerts">
    <div className="weather-section-heading"><div><span>LOCAL CONDITIONS</span><h2>Weather for your field</h2></div><button className="text-link" onClick={onOpenWeather}>Full forecast →</button></div>
    {weather ? <div className="dashboard-weather-content"><div className="dashboard-weather-now"><div><strong>{weather.current.temperature_2m}°C</strong><span>{weatherSymbol(weather.current.weather_code)} {weatherDescription(weather.current.weather_code)} · feels {weather.current.apparent_temperature}°C</span><small>{data.location.label}</small></div><span className="dashboard-weather-metrics">Humidity {weather.current.relative_humidity_2m}%<br/>Wind {weather.current.wind_speed_10m} km/h · Rain {weather.current.precipitation} mm</span></div><div className="dashboard-weather-forecast">{weather.daily.time.map((day, index) => <div key={day}><span>{formatWeatherDay(day)}</span><strong>{weatherSymbol(weather.daily.weather_code?.[index])} {weather.daily.temperature_2m_max[index]}° / {weather.daily.temperature_2m_min[index]}°</strong><small>{weather.daily.precipitation_probability_max?.[index] ?? "—"}% rain</small></div>)}</div><div className="dashboard-weather-alerts">{data.advisory.alerts.length ? data.advisory.alerts.slice(0, 2).map(item => <p key={item.topic}><strong>{item.topic}</strong> {item.message}</p>) : <p>{data.advisory.tips[0]}</p>}</div><small className="weather-updated">{weather.cache === "stale" ? "Cached" : weather.cache === "fresh" ? "Cached" : "Live"} · updated {new Date(weather.updated_at).toLocaleString()}</small></div> : <div className="dashboard-weather-empty" aria-live="polite"><p role={error ? "alert" : "status"}>{error || (loading ? "Loading weather for your saved farm…" : "Use your location or choose a farm location to view forecast and alerts. No location is guessed.")}</p><button className="weather-gps-button" onClick={detect} disabled={loading}>{loading ? "Loading…" : error ? "Try current location" : "Use current location"}</button>{error && <button className="text-link" onClick={onOpenWeather}>Choose or retry a farm location</button>}</div>}
  </section>;
}
