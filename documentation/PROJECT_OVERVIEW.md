# AgriSmart Project Overview

AgriSmart is a React/Vite web application backed by FastAPI. The backend serves the existing crop recommendation, plant disease detection, and preliminary fertilizer advisory workflows. The web application also includes an irrigation screening workflow.

## Current verified scope

- Crop recommendation uses the existing `ml_models/crop_model.joblib` bundle.
- Plant disease detection uses `ml_models/plant_disease_model_v2.keras`; it is loaded only when the detection endpoint is called.
- Fertilizer guidance is a preliminary rule-based screen with illustrative NPK thresholds.
- Irrigation guidance is a preliminary screen using manually entered conditions and illustrative thresholds.
- Web API base URL is configurable with `VITE_API_BASE_URL` (see `web/.env.example`).
- Backend unit checks are in `backend/test_api.py` and run with `python -m unittest test_api -v` from `backend/`.

## Not implemented

There is no initialized Android app, database, or authentication. Yield is available as a historical India national reference using recent FAOSTAT observations; it is not a field-level prediction. The AI assistant uses Groq Chat Completions when `GROQ_API_KEY` is configured on the backend. Weather uses Open-Meteo directly from the web client.

## Local development

1. Install backend packages from `backend/requirements.txt` in the backend environment.
2. Start FastAPI from `backend/` with `uvicorn main:app --reload`.
3. Install web packages with `npm install` in `web/` and copy `.env.example` to `.env` when a non-default API address is needed.
4. Start the web client with `npm run dev` in `web/`.

For physical Android testing, set `VITE_API_BASE_URL` to the development computer's reachable LAN address. The Android application itself is not initialized yet.
