import { useEffect, useState } from "react";
import { apiUrl } from "./api";

export default function YieldReference() {
  const [crops, setCrops] = useState([]);
  const [crop, setCrop] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(apiUrl("/yield-crops"))
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.detail || "Could not load crops."); return data; })
      .then(data => { setCrops(data.crops); setCrop(data.crops[0] || ""); })
      .catch(err => setError(err.message));
  }, []);

  async function lookup(event) {
    event.preventDefault(); setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch(apiUrl(`/yield-reference?crop=${encodeURIComponent(crop)}`));
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load yield reference.");
      setResult(data);
    } catch (err) { setError(err.message || "Could not connect to the backend."); }
    finally { setLoading(false); }
  }

  return <section className="fertilizer-page">
    <div className="fertilizer-heading"><span>FAOSTAT HISTORICAL DATA</span><h1>Yield Reference 📊</h1><p>Compare the latest available national yield observations for a crop in India.</p></div>
    <div className="fertilizer-layout">
      <form className="fertilizer-form" onSubmit={lookup}><h2>Select a crop</h2><label htmlFor="yield-crop">FAOSTAT crop category</label><select id="yield-crop" value={crop} onChange={e => setCrop(e.target.value)} disabled={!crops.length}>{crops.map(item => <option key={item}>{item}</option>)}</select><button disabled={!crop || loading}>{loading ? "Loading reference..." : "View historical reference →"}</button>{error && <p role="alert" className="fertilizer-error">{error}</p>}</form>
      <div className="fertilizer-results">{result ? <><h2>{result.crop} — India</h2><p>Recent annual observations ({result.unit})</p><div className="yield-chart" role="img" aria-label="Historical annual yield observations in kilograms per hectare">{result.years.map((year, i) => <div className="yield-bar-column" key={year}><strong>{result.annual_yields[i].toLocaleString()}</strong><span className="yield-bar-track"><i style={{ height: `${Math.max(8, result.annual_yields[i] / Math.max(...result.annual_yields) * 100)}%` }}/></span><small>{year}</small></div>)}</div><h3 className="nutrient-title">Recent reference average</h3><p><strong>{result.reference_average.toLocaleString()} kg/ha</strong></p><p className="fertilizer-note">{result.note}</p></> : <div className="empty-result"><span>📊</span><h2>Historical reference</h2><p>Choose a crop to view its latest annual national yield observations.</p></div>}</div>
    </div>
  </section>;
}
