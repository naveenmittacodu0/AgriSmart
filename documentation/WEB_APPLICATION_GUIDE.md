# Web Application Guide

## Run locally

Use Node.js and npm in `web/`:

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Set `VITE_API_BASE_URL` in `.env` to the FastAPI address reachable from the browser. For a phone on the same Wi-Fi, use the development computer's LAN IP, not `127.0.0.1`.

## Available screens

- Dashboard
- Crop recommendation
- Disease detection
- Fertilizer advisory
- Irrigation screening
- Weather search and forecast

The AI Farmer Assistant is a floating chat control available across pages; it calls the same FastAPI `/assistant` route and stays mounted when minimized.

Yield Reference shows recent national FAOSTAT yield observations for India; it does not predict an individual farm's harvest. The AI Assistant sends questions through the backend; configure `GROQ_API_KEY` there before using it. Keys are not stored in the web app.

## Checks

Run `npm run build` and `npm run lint` from `web/`.

Weather is fetched through FastAPI from Open-Meteo. Location search and current GPS selection are available on the Weather screen. A farm location is stored in browser local storage only after the farmer explicitly saves it. The dashboard and crop result can reuse that saved location. Read `WEATHER_ADVISORY_RULES.md` for cache behavior, sources and limits of the screening guidance.
