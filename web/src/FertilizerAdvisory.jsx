
import { useState } from "react";
import "./FertilizerAdvisory.css";
import { apiUrl } from "./api";

function FertilizerAdvisory() {
  const [form, setForm] = useState({
    crop: "Rice",
    nitrogen: "",
    phosphorus: "",
    potassium: "",
    ph: "",
  });

  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (event) => {
    setForm({
      ...form,
      [event.target.name]: event.target.value,
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch(
        apiUrl("/fertilizer-advice"),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            crop: form.crop,
            nitrogen: Number(form.nitrogen),
            phosphorus: Number(form.phosphorus),
            potassium: Number(form.potassium),
            ph: Number(form.ph),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to get fertilizer advice.");
      }

      setResult(data);
    } catch (err) {
      setError(err.message || "Could not connect to the backend.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fertilizer-page">
      <div className="fertilizer-heading">
        <span>SMART AGRICULTURE PLATFORM</span>
        <h1>Fertilizer Advisory 🧪</h1>
        <p>
          Analyze soil nutrient values and get preliminary fertilizer guidance.
        </p>
      </div>

      <div className="fertilizer-layout">
        <form className="fertilizer-form" onSubmit={handleSubmit}>
          <h2>Soil Information</h2>
          <p>Enter the values from your soil test report.</p>

          <label>Crop Name</label>
          <select
            name="crop"
            value={form.crop}
            onChange={handleChange}
          >
            {[
              "Rice",
              "Wheat",
              "Maize",
              "Cotton",
              "Sugarcane",
              "Groundnut",
              "Chickpea",
              "Tomato",
              "Potato",
              "Banana",
            ].map((crop) => (
              <option key={crop} value={crop}>
                {crop}
              </option>
            ))}
          </select>

          <div className="nutrient-grid">
            <div>
              <label>Nitrogen (N)</label>
              <input
                type="number"
                name="nitrogen"
                min="0"
                step="any"
                placeholder="e.g. 200"
                value={form.nitrogen}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label>Phosphorus (P)</label>
              <input
                type="number"
                name="phosphorus"
                min="0"
                step="any"
                placeholder="e.g. 15"
                value={form.phosphorus}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label>Potassium (K)</label>
              <input
                type="number"
                name="potassium"
                min="0"
                step="any"
                placeholder="e.g. 100"
                value={form.potassium}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label>Soil pH</label>
              <input
                type="number"
                name="ph"
                min="0"
                max="14"
                step="any"
                placeholder="e.g. 6.5"
                value={form.ph}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <p className="fertilizer-unit">
            NPK unit: kg/ha
          </p>

          <button type="submit" disabled={loading}>
            {loading ? "Analyzing Soil..." : "Get Fertilizer Advice →"}
          </button>

          {error && <p className="fertilizer-error">{error}</p>}
        </form>

        <div className="fertilizer-results">
          {!result ? (
            <div className="empty-result">
              <span>🌱</span>
              <h2>Your Soil Analysis</h2>
              <p>
                Enter your soil values and submit the form to view
                nutrient status and preliminary suggestions.
              </p>
            </div>
          ) : (
            <>
              <h2>Soil Analysis Results</h2>

              <div className="fertilizer-result-header">
                <span>Selected Crop</span>
                <h3>{result.crop}</h3>
                <small>Soil pH: {result.soil_ph} — {result.soil_ph_status}</small>
              </div>

              <h3 className="nutrient-title">Nutrient Status</h3>

              <div className="nutrient-status-grid">
                {Object.entries(result.nutrient_status).map(
                  ([nutrient, status]) => (
                    <div className="nutrient-status-card" key={nutrient}>
                      <span>{nutrient}</span>
                      <strong className={status.toLowerCase()}>
                        {status}
                      </strong>
                    </div>
                  )
                )}
              </div>

              <h3 className="nutrient-title">Fertilizer Suggestions</h3>

              <ul className="fertilizer-suggestions">
                {result.fertilizer_suggestions.map((suggestion, index) => (
                  <li key={index}>{suggestion}</li>
                ))}
              </ul>

              <p className="fertilizer-note">{result.note}</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default FertilizerAdvisory;
