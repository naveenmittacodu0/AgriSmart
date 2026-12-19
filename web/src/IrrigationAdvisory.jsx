import { useState } from "react";
import { apiUrl } from "./api";

const initial = { crop: "Rice", temperature: "", humidity: "", rainfall_mm_7d: "", soil_moisture: "" };
const fields = [
  ["temperature", "Temperature (°C)", "e.g. 30", -50, 70],
  ["humidity", "Relative humidity (%)", "e.g. 65", 0, 100],
  ["rainfall_mm_7d", "Rainfall in last 7 days (mm)", "e.g. 12", 0, 2000],
  ["soil_moisture", "Soil moisture (%)", "e.g. 35", 0, 100],
];

export default function IrrigationAdvisory() {
  const [form, setForm] = useState(initial);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch(apiUrl("/irrigation-advice"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, temperature: Number(form.temperature), humidity: Number(form.humidity), rainfall_mm_7d: Number(form.rainfall_mm_7d), soil_moisture: Number(form.soil_moisture) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to get irrigation guidance.");
      setResult(data);
    } catch (err) { setError(err.message || "Could not connect to the backend."); }
    finally { setLoading(false); }
  }

  return <section className="fertilizer-page">
    <div className="fertilizer-heading"><span>FIELD CHECK</span><h1>Irrigation Advisory 💧</h1><p>Enter recent field conditions for a preliminary irrigation screening.</p></div>
    <div className="fertilizer-layout">
      <form className="fertilizer-form" onSubmit={submit}>
        <h2>Field Conditions</h2>
        <label htmlFor="irrigation-crop">Crop</label>
        <input id="irrigation-crop" required maxLength={50} value={form.crop} onChange={e => setForm({ ...form, crop: e.target.value })} />
        <div className="nutrient-grid">{fields.map(([key, label, placeholder, min, max]) => <div key={key}>
          <label htmlFor={key}>{label}</label><input id={key} type="number" step="any" min={min} max={max} required placeholder={placeholder} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} />
        </div>)}</div>
        <button type="submit" disabled={loading}>{loading ? "Checking conditions..." : "Get irrigation guidance →"}</button>
        {error && <p className="fertilizer-error" role="alert">{error}</p>}
      </form>
      <div className="fertilizer-results">{result ? <>
        <h2>{result.status}</h2><p>{result.recommendation}</p><p className="fertilizer-note">{result.note}</p>
      </> : <div className="empty-result"><span>💧</span><h2>Field screening</h2><p>Submit recent rainfall, weather, and soil moisture to view preliminary guidance.</p></div>}</div>
    </div>
  </section>;
}
