
import { useState } from "react";
import "./CropRecommendation.css";
import { apiUrl } from "./api";
import { fetchWeatherAdvisory, getSavedFarmLocation } from "./weatherApi";

const initialValues = {
  N: "",
  P: "",
  K: "",
  temperature: "",
  humidity: "",
  ph: "",
  rainfall: "",
};

const fields = [
  { name: "N", label: "Nitrogen (N)", placeholder: "Example: 90" },
  { name: "P", label: "Phosphorus (P)", placeholder: "Example: 42" },
  { name: "K", label: "Potassium (K)", placeholder: "Example: 43" },
  { name: "temperature", label: "Temperature (°C)", placeholder: "Example: 20.87" },
  { name: "humidity", label: "Humidity (%)", placeholder: "Example: 82" },
  { name: "ph", label: "Soil pH", placeholder: "Example: 6.5" },
  { name: "rainfall", label: "Rainfall (mm)", placeholder: "Example: 202.94" },
];

function CropRecommendation({ onOpenWeather }) {
  const [values, setValues] = useState(initialValues);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [growthStage, setGrowthStage] = useState("");
  const [weatherContext, setWeatherContext] = useState(null);
  const [weatherError, setWeatherError] = useState("");
  const [weatherLoading, setWeatherLoading] = useState(false);

  const handleChange = (event) => {
    setValues({
      ...values,
      [event.target.name]: event.target.value,
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const input = Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          key,
          Number(value),
        ])
      );

      const response = await fetch(
        apiUrl("/recommend-crop"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail
            ? JSON.stringify(data.detail)
            : "Prediction failed"
        );
      }

      setResult(data);
      setLoading(false);
      setWeatherContext(null);
      setWeatherError("");
      const farm = getSavedFarmLocation();
      if (farm) {
        setWeatherLoading(true);
        try {
          const weatherData = await fetchWeatherAdvisory({ location: farm, crop: data.recommended_crop, growthStage, soilPh: values.ph });
          setWeatherContext(weatherData);
        } catch (weatherFailure) {
          setWeatherError(weatherFailure.message || "Weather context is unavailable.");
        } finally { setWeatherLoading(false); }
      }
    } catch (err) {
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="crop-recommendation" id="recommendation">
      <div className="crop-heading">
        <span>🌱 AI POWERED AGRICULTURE</span>
        <h2>Crop Recommendation System</h2>
        <p>
          Enter your soil and weather details to discover
          suitable crops using our machine learning model.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="crop-form-grid">
          {fields.map((field) => (
            <div className="crop-input-group" key={field.name}>
              <label htmlFor={field.name}>{field.label}</label>

              <input
                id={field.name}
                name={field.name}
                type="number"
                step="any"
                min="0"
                max={
                  field.name === "humidity" ? 100 :
                  field.name === "ph" ? 14 :
                  field.name === "temperature" ? 70 :
                  undefined
                }
                required
                value={values[field.name]}
                onChange={handleChange}
                placeholder={field.placeholder}
              />
            </div>
          ))}
        </div>
        <div className="crop-weather-options"><label htmlFor="crop-growth-stage">Growth stage for additional weather screening</label><select id="crop-growth-stage" value={growthStage} onChange={event => setGrowthStage(event.target.value)}><option value="">Not specified</option><option>Establishment</option><option>Vegetative</option><option>Flowering</option><option>Grain or fruit filling</option><option>Harvest</option></select><small>Weather screening does not change the Random Forest inputs or its prediction.</small></div>

        <button
          className="recommend-button"
          type="submit"
          disabled={loading}
        >
          {loading ? "Analyzing Your Soil..." : "🌿 Get Crop Recommendation"}
        </button>
      </form>

      {error && (
        <div className="crop-error">
          Error: {error}
        </div>
      )}

      {result && (
        <div className="crop-result">
          <span className="result-label">AI RECOMMENDATION</span>

          <h2>🌾 {result.recommended_crop}</h2>

          <div className="confidence-meter"><div><span>Model confidence</span><strong>{result.confidence}%</strong></div><progress max="100" value={result.confidence} aria-label={`Model confidence ${result.confidence}%`}/></div>

          <h3>Top 3 Predictions</h3>

          {result.top_recommendations.map((item) => (
            <div className="prediction-row" key={item.crop}>
              <span>{item.crop}</span>
              <strong>{item.confidence}%</strong>
            </div>
          ))}

          <p className="result-note">
            This is a model prediction, not a guarantee of crop suitability.
            Verify soil conditions, local climate and agricultural guidance
            before planting.
          </p>
        </div>
      )}
      {result && <section className="crop-weather-context" aria-live="polite"><span className="result-label">SEPARATE WEATHER ASSESSMENT</span><h3>Weather context for {result.recommended_crop}</h3>{weatherLoading ? <p>Loading forecast and screening…</p> : weatherContext ? <><p>{weatherContext.location.label} · {weatherContext.weather.current.temperature_2m}°C now · {weatherContext.weather.current.apparent_temperature}°C feels like</p><p>7-day outlook: {Math.max(...(weatherContext.weather.daily.temperature_2m_max || [0]))}°C highest forecast · {Math.max(...(weatherContext.weather.daily.precipitation_probability_max || [0]))}% maximum rain probability.</p><strong>{weatherContext.advisory.suitability.assessment}</strong><p>{weatherContext.advisory.suitability.heat_days_35c_or_more} forecast day(s) ≥35°C and {weatherContext.advisory.suitability.cold_nights_below_5c} night(s) &lt;5°C.</p><p>{weatherContext.advisory.suitability.note}</p><small>Soil context: pH {weatherContext.advisory.soil_context.soil_ph ?? "not provided"}; values are farmer-entered and do not alter weather thresholds.</small>{weatherContext.advisory.alerts.map(item => <p className="crop-weather-alert" key={item.topic}><strong>{item.topic}:</strong> {item.message}</p>)}<small>The existing model recommendation above is unchanged. This is weather context, not trained crop suitability or a yield prediction.</small></> : <><p>{weatherError || "Save a farm location on the Weather page to view local current conditions and forecast with this recommendation."}</p><button className="weather-secondary-button" type="button" onClick={onOpenWeather}>Set farm location / view weather</button></>}</section>}
    </section>
  );
}

export default CropRecommendation;
