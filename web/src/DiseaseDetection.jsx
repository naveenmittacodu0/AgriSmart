
import { useEffect, useState } from "react";
import "./DiseaseDetection.css";
import { apiUrl } from "./api";

function DiseaseDetection() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const selectImage = (file) => {
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }

    setSelectedFile(file);
    setPreview(URL.createObjectURL(file));
    setResult(null);
    setError("");
  };

  const handleImageChange = (event) => selectImage(event.target.files?.[0]);
  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    selectImage(event.dataTransfer.files?.[0]);
  };

  const detectDisease = async () => {
    if (!selectedFile) {
      setError("Please upload a leaf image first.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const response = await fetch(
        apiUrl("/detect-disease"),
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Disease detection failed.");
      }

      setResult(data);
    } catch (err) {
      setError(err.message || "Unable to connect to the backend.");
    } finally {
      setLoading(false);
    }
  };

  const formatDiseaseName = (name) => {
    return name
      .replaceAll("___", " - ")
      .replaceAll("_", " ");
  };

  return (
    <div className="disease-page">
      <div className="disease-heading">
        <div>
          <span className="disease-tag">AI POWERED AGRICULTURE</span>
          <h1>Plant Disease Detection</h1>
          <p>
            Upload a leaf image and let AI identify possible plant diseases.
          </p>
        </div>
      </div>

      <div className="disease-card">
        <div className={`upload-section ${isDragging ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop}>
          <div className="upload-icon">🌿</div>

          <h2>Upload Leaf Image</h2>

          <p>
            Choose a clear photo of a plant leaf for disease analysis.
          </p>

          <label className="upload-button">
            Choose Image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageChange}
              hidden
            />
          </label>

          {preview && (
            <div className="image-preview">
              <img src={preview} alt="Selected plant leaf" />
              <p>{selectedFile?.name}</p>
            </div>
          )}

          <button
            className="detect-button"
            onClick={detectDisease}
            disabled={!selectedFile || loading}
          >
            {loading ? "Analyzing Leaf..." : "Detect Disease"}
          </button>

          {error && <p className="disease-error" role="alert">{error}</p>}
        </div>

        {result && (
          <div className="result-section" aria-live="polite">
            <h2>Detection Results</h2>

            <div className="main-result">
              <span>Predicted Disease</span>
              <h3>
                {formatDiseaseName(result.predicted_disease)}
              </h3>
              <strong>{result.confidence}%</strong>
              <p>Model confidence score</p>
            </div>

            <h3 className="top-heading">Top 3 Predictions</h3>

            {result.top_predictions.map((prediction, index) => (
              <div className="prediction-row" key={prediction.disease}>
                <div className="prediction-info">
                  <span>
                    {index + 1}. {formatDiseaseName(prediction.disease)}
                  </span>
                  <strong>{prediction.confidence}%</strong>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${prediction.confidence}%` }}
                  />
                </div>
              </div>
            ))}

            <p className="result-note">
              AI predictions are advisory estimates, not confirmed diagnoses.
              Results may vary with image quality and real-world conditions.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default DiseaseDetection;
