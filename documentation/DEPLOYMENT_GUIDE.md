# Deployment Guide

## Current status

The backend is prepared for Render configuration but has not been deployed. The Render service settings and environment variables below are required before the web application can use the production API.

## Render web service

Connect the private `naveenmittacodu0/AgriSmart` repository and use the `main` branch.

| Setting | Value |
| --- | --- |
| Runtime | Python |
| Root directory | Leave blank (repository root) |
| Python version | `3.12.11` |
| Build command | `pip install -r backend/requirements.txt` |
| Start command | `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Health check path | `/health` |

Keep the service root at the repository root. `backend/main.py` loads the crop model, disease model, class manifest, and yield CSV from sibling paths in the repository.

## Render environment variables

Set these in the Render service's Environment settings:

```text
PYTHON_VERSION=3.12.11
GROQ_API_KEY=<enter as a Render secret; never commit it>
GROQ_MODEL=openai/gpt-oss-20b
CORS_ORIGINS=https://agri-smart-hazel-ten.vercel.app,http://localhost:5173,http://127.0.0.1:5173
```

`CORS_ORIGINS` accepts a comma-separated list of explicit origins and trims whitespace around each entry. Wildcard origins are rejected. If the variable is unset or contains no origins, the backend defaults to the Vercel production origin and the two Vite localhost origins.

The Groq key is read only by the backend. Enter it as a Render secret; do not add it to this file, a `.env` file committed to Git, or frontend configuration.

## Runtime files and dependencies

The backend requires these repository files at their existing paths:

- `ml_models/crop_model.joblib`
- `ml_models/plant_disease_model_v2.keras`
- `datasets/PlantVillage/splits/color_train.txt`
- `datasets/india_crop_yield_faostat.csv`

The first three are used at startup or disease inference; the yield CSV is loaded when present. Keep the Render root directory at the repository root so these files are available. `backend/requirements.txt` pins the backend's direct dependencies to the versions verified in the existing working environment.

## Frontend configuration

Set the Vercel build-time variable `VITE_API_BASE_URL` to the deployed Render HTTPS API base URL. The backend CORS allowlist must include the exact frontend origin `https://agri-smart-hazel-ten.vercel.app` (without a trailing slash).

## Deployment checks

After configuring Render, verify:

1. The service build completes with Python 3.12.11.
2. `GET /health` returns a ready crop model status.
3. `GET /crops` and `POST /recommend-crop` work.
4. `POST /detect-disease` loads the disease model on first use.
5. The web app can call the backend from the Vercel origin.
6. Weather routes can reach Open-Meteo and, for reverse geocoding, Nominatim.
7. `POST /assistant` works after `GROQ_API_KEY` is set in Render.

No Render deployment or live production API test is claimed by this guide.
