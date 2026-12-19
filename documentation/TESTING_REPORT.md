# Testing Report

Last updated: 2026-12-17

## Checks run

- Backend: `python -m unittest test_api -v` from `backend/` — **12 passed**. Coverage includes crop input validation and a prediction through the existing crop model, health/crop list, fertilizer response, irrigation response, yield reference data, image size/format rejection, and mocked Groq success, missing key, blank question, and provider error behavior.
- Backend syntax: Python compilation of `main.py` and `test_api.py` passed in the project environment.
- Web: `npm run build` — passed.
- Web: `npm run lint` — passed.

## Not verified

- Live HTTP server interaction and browser-to-backend requests.
- Disease model inference on uploaded images. Upload validation is covered, but no inference test was run.
- Weather lookups against Open-Meteo from the running browser.
- Android device behavior (mobile app not initialized).
- Live Groq call (requires a configured `GROQ_API_KEY` and working outbound access).
- Disease model inference on uploaded images.
- Database, Android, and production deployment.

Crop prediction passes the model inputs as a dataframe in the feature order stored in the model bundle, matching the training representation.
