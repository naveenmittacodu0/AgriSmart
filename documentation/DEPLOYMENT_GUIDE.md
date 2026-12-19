# Deployment Readiness

## Current status

The application is suitable for local development only. No production deployment has been configured or performed.

## Web

Build with `npm run build` in `web/`. Configure `VITE_API_BASE_URL` at build time to point to the deployed API over HTTPS. Weather lookups require browser access to Open-Meteo.

## Backend

Install `backend/requirements.txt` in a compatible Python environment and serve `main:app` from the `backend/` directory with an ASGI server. The serialized ML models and disease class manifest must be deployed at the project-relative locations expected by `backend/main.py`.

Before production, configure allowed CORS origins for the deployed web client, HTTPS termination, bounded request sizes at the proxy and application, health/readiness behavior, logs, and monitoring. No secrets or production environment configuration are included in this repository.

## Not ready for deployment

There is no production database, authentication, Android build, yield prediction service, or AI assistant provider. Do not advertise these as available. No deployment or public release has been performed.
