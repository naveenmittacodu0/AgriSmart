# Project Structure

```text
backend/
  main.py                         FastAPI app, schemas, route handlers, model loading
  requirements.txt                Backend runtime and test dependencies
  services/fertilizer_advisor.py  Rule-based fertilizer screening logic
  test_api.py                     Direct route/helper contract checks
datasets/
  Crop_recommendation.csv         Crop model dataset
  PlantVillage/splits/            PlantVillage train/test path manifests
ml_models/
  crop_model.joblib               Existing crop recommendation model bundle
  plant_disease_model_v2.keras    Existing disease model used by API
  train_*.py                      Model training scripts
web/
  src/App.jsx                     Dashboard and navigation
  src/api.js                      Configurable backend URL helper
  src/*Recommendation.jsx         Existing advisory screens
  src/IrrigationAdvisory.jsx      Irrigation screening UI
  src/Weather.jsx                 Location weather and forecast UI
  .env.example                    Web API URL example
documentation/                    Verified project and API guides
mobile/                           Empty; Android project not initialized
```

Large raw PlantVillage image paths are omitted from this summary. Model artifacts and datasets should be preserved; model retraining is not part of routine app development.
