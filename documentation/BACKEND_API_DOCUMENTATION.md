# Backend API

Base URL during local development: `http://127.0.0.1:8000`.

## `GET /`

Returns a basic service welcome message.

## `GET /health`

Returns crop-model readiness and whether the disease model has been loaded. The disease model loads on the first detection request.

## `GET /crops`

Returns `{"crops": [...]}` using the existing crop model class labels.

## `POST /recommend-crop`

JSON fields: `N`, `P`, `K`, `temperature`, `humidity`, `ph`, `rainfall`. Values are validated before prediction. Returns the recommended crop, confidence, and up to three ranked recommendations.

## `POST /detect-disease`

Multipart field: `file`. Accepts JPEG, PNG, or WebP images up to 10 MiB. Returns the predicted disease label, confidence, and up to three predictions. Predictions are model outputs, not confirmed diagnoses.

## `POST /fertilizer-advice`

JSON fields: `crop`, `nitrogen`, `phosphorus`, `potassium`, `ph`. Returns nutrient screening, preliminary suggestions, and a limitations note. NPK thresholds are illustrative and are not fertilizer application rates.

## `POST /irrigation-advice`

JSON fields: `crop`, `temperature`, `humidity`, `rainfall_mm_7d`, `soil_moisture`. Returns preliminary screening guidance and a limitations note. Thresholds are illustrative and are not calibrated for crop, soil, or location.

## `GET /yield-crops`

Returns crop categories included in the filtered India FAOSTAT yield dataset.

## `GET /yield-reference?crop={name}`

Returns recent annual national observations and their average in kg/ha. This is a historical reference only, not a farm-level forecast.

## `POST /assistant`

JSON body: `{"question":"..."}` (3–2000 non-whitespace characters). Uses Groq Chat Completions through the OpenAI-compatible Python SDK. Configure `GROQ_API_KEY` and optionally `GROQ_MODEL` in the backend process environment; see `backend/.env.example`. The default model is `openai/gpt-oss-20b`. Without a key, the route returns HTTP 503. Rate limits return a safe HTTP 503; provider failures return a safe HTTP 502. Credentials remain server side.

## Weather and location

Weather requests are proxied by FastAPI; browser and mobile clients do not call weather providers directly.

- `GET /weather/geocode?q={place}` returns up to five Open-Meteo geocoding results for a manually entered place.
- `GET /weather/reverse-geocode?latitude={lat}&longitude={lon}` returns the submitted coordinates and a best-effort `name` from OpenStreetMap Nominatim. A successful lookup includes available `village`, `town`, `locality`, `city`, `district`, `state` (`admin1` for compatibility) and `country` values. Missing address components are null. `lookup_status` is `resolved`, `not_found` or `provider_unavailable`. The last two statuses allow callers to fall back to the submitted coordinates. Upstream queries use coordinates rounded to 0.001° and are spaced at least 1.05 seconds apart per server process. The in-memory cache reuses place data for the same rounded coordinates and allows immediate retries after a provider error, subject to the existing request limits and spacing. The UI attributes OpenStreetMap. Confirm scale and policy compliance or configure an alternate provider before a high-traffic commercial deployment.
- `GET /weather?latitude={lat}&longitude={lon}` returns current, hourly and daily data for seven forecast days, including rain probability, precipitation, wind, weather code and sunrise/sunset. The response includes `updated_at`, timezone, source and cache status (`live`, `fresh`, or `stale`).
- `POST /weather-advisory` accepts latitude/longitude and optional location label, crop, growth stage, soil moisture and soil pH. It returns weather data plus documented risk indicators and field tips. It does not diagnose disease, calculate yield, or modify the Random Forest prediction.

Coordinates are validated against WGS84 bounds. Weather requests time out after eight seconds. Forecasts cache in backend memory for 15 minutes; on provider failure an older response may be returned as `stale` for up to six hours. Geocoding cache is in memory for 24 hours. No coordinates are written to server files or a database. The web client saves a farm location in browser local storage only after the farmer explicitly chooses to save it.

The screening rules are documented in `WEATHER_ADVISORY_RULES.md`. They need agronomist review and localization before production use.

### Configure and run

In PowerShell, from the project root, set the variables in the same terminal used to start the backend:

```powershell
$env:GROQ_API_KEY = "YOUR_GROQ_API_KEY"
$env:GROQ_MODEL = "openai/gpt-oss-20b"
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000 --app-dir backend
```

The real key must not be placed in `.env.example`, React files, or mobile files. The OpenAI-compatible SDK is pinned in `backend/requirements.txt`; no new package was installed during this provider switch because it was already present in the backend environment.

## CORS and configuration

The backend currently permits the local Vite origins `http://localhost:5173` and `http://127.0.0.1:5173`. Web API URL is configured separately using `VITE_API_BASE_URL`. Production origins and secrets still need deployment-specific configuration.
