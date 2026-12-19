import { useMemo, useState } from "react";
import { fetchWeatherAdvisory, findWeatherLocations, formatWeatherDay, formatWeatherHour, getCurrentCoordinates, getSavedFarmLocation, removeSavedFarmLocation, reverseGeocode, saveFarmLocation, weatherDescription, weatherSymbol } from "./weatherApi";

function locationText(location) {
  if (!location) return "";
  return [location.name, location.admin1, location.country].filter(Boolean).join(", ") || `GPS location · ${Number(location.latitude).toFixed(3)}, ${Number(location.longitude).toFixed(3)}`;
}

function Weather() {
  const [place, setPlace] = useState("");
  const [locations, setLocations] = useState([]);
  const [location, setLocation] = useState(null);
  const [result, setResult] = useState(null);
  const [crop, setCrop] = useState("");
  const [growthStage, setGrowthStage] = useState("");
  const [soilMoisture, setSoilMoisture] = useState("");
  const [soilPh, setSoilPh] = useState("");
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const savedFarm = getSavedFarmLocation();

  async function loadLocation(selected, extra = {}) {
    setLoading(true); setError(""); setLocations([]); setLocation(selected);
    try {
      const data = await fetchWeatherAdvisory({ location: selected, crop: extra.crop ?? crop, growthStage: extra.growthStage ?? growthStage, soilMoisture: extra.soilMoisture ?? soilMoisture, soilPh: extra.soilPh ?? soilPh });
      setResult(data);
    } catch (err) { setResult(null); setError(err.message || "Weather data is unavailable. Try again later."); }
    finally { setLoading(false); }
  }

  async function searchPlaces(event) {
    event.preventDefault(); setError(""); setLocations([]);
    try {
      const data = await findWeatherLocations(place);
      if (!data.results?.length) setError("No matching place found. Try a town, district, or postal code.");
      else setLocations(data.results);
    } catch (err) { setError(err.message); }
  }

  async function detectLocation() {
    setLoading(true); setError("");
    try {
      const coordinates = await getCurrentCoordinates();
      const resolved = await reverseGeocode(coordinates.latitude, coordinates.longitude);
      await loadLocation(resolved);
    } catch (err) { setLoading(false); setError(err.message); }
  }

  async function useSavedFarm() {
    const saved = getSavedFarmLocation();
    if (saved) await loadLocation(saved);
  }

  function rememberFarm() {
    if (!location) return;
    try { saveFarmLocation(location); setSavedMessage("Farm location saved in this browser."); setError(""); }
    catch { setError("Could not save this farm location in browser storage."); }
  }

  function forgetFarm() { removeSavedFarmLocation(); setSavedMessage("Saved farm location removed from this browser."); }

  const weather = result?.weather;
  const advisory = result?.advisory;
  const hourlyStart = useMemo(() => {
    if (!weather?.hourly?.time?.length) return 0;
    const now = weather.current?.time || "";
    const index = weather.hourly.time.findIndex(time => time >= now);
    return Math.max(0, index);
  }, [weather]);
  const hourly = weather?.hourly;
  const hourlyIndices = hourly ? hourly.time.map((_, i) => i).slice(hourlyStart, hourlyStart + 24) : [];
  const daily = weather?.daily;

  return <section className="weather-page">
    <div className="weather-heading"><span>LOCATION-AWARE FARM PLANNING</span><h1>Live weather & field outlook</h1><p>Choose a location to see current conditions, a seven-day forecast and weather-based risk indicators.</p></div>
    <div className="weather-location-grid">
      <div className="weather-location-card">
        <h2>Your farm location</h2>
        <p className="weather-privacy">GPS coordinates are sent to Open-Meteo for weather and OpenStreetMap for a place name. Manual search uses Open-Meteo. Coordinates stay in this browser only if you explicitly save a farm location.</p>
        <button className="weather-gps-button" onClick={detectLocation} disabled={loading}>{loading ? "Loading location weather…" : "Use my current location"}</button>
        {savedFarm && <><button className="weather-secondary-button" onClick={useSavedFarm} disabled={loading}>Use saved farm · {locationText(savedFarm)}</button><button className="weather-forget-button" onClick={forgetFarm}>Forget saved farm location</button></>}
        <form className="weather-search" onSubmit={searchPlaces}><label htmlFor="weather-place">Or search a town, district, or postal code</label><div><input id="weather-place" required minLength={2} maxLength={100} value={place} onChange={e => setPlace(e.target.value)} placeholder="e.g. Hyderabad"/><button type="submit">Search</button></div></form>
        {!!locations.length && <div className="weather-place-results" role="list" aria-label="Matching places">{locations.map(item => <button key={`${item.latitude}-${item.longitude}`} role="listitem" onClick={() => loadLocation(item)} disabled={loading}><strong>{item.name}</strong><span>{[item.admin1, item.country].filter(Boolean).join(", ")}</span></button>)}</div>}
        {location && <div className="weather-selected"><strong>Selected: {locationText(location)}</strong><small>{Number(location.latitude).toFixed(4)}, {Number(location.longitude).toFixed(4)} · not saved unless you choose to save it</small><button onClick={rememberFarm}>Save as my farm location</button>{savedMessage && <small role="status">{savedMessage}</small>}</div>}
        <div className="weather-context-fields"><label>Crop (optional)<input value={crop} maxLength={50} onChange={e => setCrop(e.target.value)} placeholder="e.g. Rice"/></label><label>Growth stage (optional)<select value={growthStage} onChange={e => setGrowthStage(e.target.value)}><option value="">Select stage</option><option>Establishment</option><option>Vegetative</option><option>Flowering</option><option>Grain or fruit filling</option><option>Harvest</option></select></label><label>Soil moisture % (optional)<input type="number" min="0" max="100" value={soilMoisture} onChange={e => setSoilMoisture(e.target.value)} placeholder="From a field sensor/test"/></label><label>Soil pH (optional)<input type="number" min="0" max="14" step="0.1" value={soilPh} onChange={e => setSoilPh(e.target.value)} placeholder="From a soil test"/></label><button className="weather-refresh-button" onClick={() => location && loadLocation(location)} disabled={!location || loading}>Update advisory with these details</button></div>
        {error && <p role="alert" className="weather-error">{error}</p>}
      </div>
      {weather ? <section className="weather-current-card" aria-label="Current weather">
        <div className="weather-card-top"><div><span>CURRENT CONDITIONS</span><h2>{result.location.label || locationText(result.location)}</h2></div><span className="weather-icon" aria-label={weatherDescription(weather.current.weather_code)} title={weatherDescription(weather.current.weather_code)}>{weatherSymbol(weather.current.weather_code)}</span></div>
        <div className="weather-temperature">{weather.current.temperature_2m}<sup>°C</sup></div>
        <p className="weather-condition">{weatherDescription(weather.current.weather_code)} · Feels like {weather.current.apparent_temperature}°C</p>
        <div className="weather-metrics"><div><span>Humidity</span><strong>{weather.current.relative_humidity_2m}%</strong></div><div><span>Wind</span><strong>{weather.current.wind_speed_10m} km/h · {weather.current.wind_direction_10m}°</strong></div><div><span>Precipitation</span><strong>{weather.current.precipitation} mm</strong></div><div><span>Rain now</span><strong>{weather.current.rain} mm</strong></div></div>
        <div className="weather-sunrise"><span>Sunrise <strong>{daily?.sunrise?.[0]?.slice(11, 16) || "—"}</strong></span><span>Sunset <strong>{daily?.sunset?.[0]?.slice(11, 16) || "—"}</strong></span></div>
        <p className="weather-updated">{weather.cache === "stale" ? "Cached forecast · " : weather.cache === "fresh" ? "Cached forecast · " : "Live forecast · "}Updated {new Date(weather.updated_at).toLocaleString()} · Open-Meteo · Location time {weather.timezone || "not provided"}</p>
      </section> : <section className="weather-current-card weather-empty"><span className="weather-icon">☁</span><h2>Weather appears here</h2><p>Allow location access or search and select a place. No location is guessed.</p></section>}
    </div>

    {daily && <section className="weather-section"><div className="weather-section-heading"><div><span>7-DAY OUTLOOK</span><h2>Plan around the forecast</h2></div><p>Forecasts are model guidance and can change.</p></div><div className="weather-daily-grid">{daily.time.map((day, index) => <article className="weather-day-card" key={day}><span>{formatWeatherDay(day)}</span><span className="weather-day-icon" aria-label={weatherDescription(daily.weather_code?.[index])}>{weatherSymbol(daily.weather_code?.[index])}</span><strong>{weatherDescription(daily.weather_code?.[index])}</strong><div><b>{daily.temperature_2m_max[index]}°</b><span>{daily.temperature_2m_min[index]}°C</span></div><small>Rain chance {daily.precipitation_probability_max?.[index] ?? "—"}% · {daily.precipitation_sum?.[index] ?? "—"} mm</small><small>Max wind {daily.wind_speed_10m_max?.[index] ?? "—"} km/h</small></article>)}</div></section>}

    {hourly && <section className="weather-section"><div className="weather-section-heading"><div><span>COMING HOURS</span><h2>Hourly conditions</h2></div><p>Next 24 forecast hours · location time</p></div><div className="weather-hourly-scroll"><table className="weather-hourly-table"><thead><tr><th>Local time</th><th>Conditions</th><th>Temp</th><th>Humidity</th><th>Rain chance</th><th>Precip.</th><th>Wind</th></tr></thead><tbody>{hourlyIndices.map(index => <tr key={hourly.time[index]}><td>{formatWeatherHour(hourly.time[index])}</td><td>{weatherSymbol(hourly.weather_code?.[index])} {weatherDescription(hourly.weather_code?.[index])}</td><td>{hourly.temperature_2m[index]}°C</td><td>{hourly.relative_humidity_2m[index]}%</td><td>{hourly.precipitation_probability?.[index] ?? "—"}%</td><td>{hourly.precipitation?.[index] ?? "—"} mm</td><td>{hourly.wind_speed_10m?.[index] ?? "—"} km/h</td></tr>)}</tbody></table></div></section>}

    {advisory && <section className="weather-section"><div className="weather-section-heading"><div><span>WEATHER-BASED SCREENING</span><h2>Field alerts & practical tips</h2></div><p>Risk indicators, not confirmed crop problems.</p></div><div className="weather-advisory-grid"><div className="weather-alert-list">{advisory.alerts.length ? advisory.alerts.map(alert => <article className={`weather-alert weather-alert-${alert.level}`} key={alert.topic}><strong>{alert.topic}</strong><p>{alert.message}</p></article>) : <article className="weather-alert weather-alert-calm"><strong>No threshold-based alert right now</strong><p>This does not rule out field risks. Continue scouting and follow local advisories.</p></article>}</div><div className="weather-tips-card"><h3>Farm planning tips</h3>{advisory.tips.map((tip, index) => <p key={index}>{tip}</p>)}<div className="weather-suitability"><strong>{advisory.suitability.assessment}</strong><span>{advisory.suitability.heat_days_35c_or_more} forecast day(s) ≥35°C · {advisory.suitability.cold_nights_below_5c} night(s) &lt;5°C</span><small>{advisory.suitability.note}</small><small>Soil context: moisture {advisory.soil_context.soil_moisture_percent ?? "not provided"}% · pH {advisory.soil_context.soil_ph ?? "not provided"}. Values are farmer-entered; pH does not alter weather thresholds.</small></div></div></div><p className="weather-limits">{advisory.risk_note} Weather-based screening is illustrative; it is not a diagnosis or a crop-specific yield/suitability prediction.</p></section>}

    {weather && <p className="weather-attribution">Weather forecast: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>{location?.source === "OpenStreetMap" && <> · Place name: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></>}</p>}
  </section>;
}

export default Weather;

