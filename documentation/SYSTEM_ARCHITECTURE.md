# System Architecture

## Current system

```text
React + Vite web app
  ├─ Crop, disease, fertilizer, irrigation screens ──> FastAPI
  └─ Weather screen ──> Open-Meteo geocoding and forecast APIs

FastAPI
  ├─ Existing Random Forest crop model (loaded at startup)
  ├─ MobileNetV2 disease model (loaded on first disease request)
  ├─ Rule-based fertilizer screening
  ├─ Rule-based irrigation screening
  ├─ Historical FAOSTAT yield reference
  └─ Optional Groq Chat Completions assistant (backend key required)
```

The web app uses `VITE_API_BASE_URL` for backend routes. Local backend CORS currently allows Vite's localhost origins. Weather is fetched by the browser and has no API key configuration in this project.

## Current API modules

- Crop recommendation: validated JSON input, existing serialized model, ranked predictions.
- Disease detection: bounded upload read, image format validation, model inference.
- Fertilizer advice: illustrative threshold screening.
- Irrigation advice: illustrative screening using user-entered current conditions.

## Not present

No database or persistence layer, authentication, Android client, yield model, or AI assistant provider is wired into this architecture. Production hosting, secrets management, HTTPS, production CORS origins, and weather service behavior need environment-specific design and verification.
