# AgriSmart weather service and advisory rules

## Data and location flow

- Browser location is requested only after the farmer selects **Use my current location**. A denied or unavailable permission leaves the page usable through manual search.
- Place search uses the FastAPI `/weather/geocode` proxy and Open-Meteo's Geocoding API. The selected result is explicit; the app never chooses a location silently.
- FastAPI uses OpenStreetMap Nominatim for best-effort reverse geocoding. Mobile previews the available place name and address components with an approximate-location label. If a place name is unavailable, mobile offers rounded coordinates and manual search. The user confirms the preview before mobile saves the selection. Place names are attributed to OpenStreetMap.
- Weather requests go through FastAPI `/weather` and `/weather-advisory`. The backend makes bounded 8-second Open-Meteo requests.
- Weather data is cached in process memory for 15 minutes using a coarse 0.01° cache cell and rounded cache metadata. If a refresh fails, the server can return an earlier response for up to 6 hours and mark it `cache: stale`. The mobile app rounds GPS fixes to 0.001° before sending them to FastAPI for reverse lookup. The backend caches place-search results and completed reverse lookups in memory for up to 24 hours. A provider error can be retried under the existing request limits. The mobile app saves the confirmed location and last successful forecast in AsyncStorage.
- A farm location is written to browser local storage only after the farmer selects **Save as my farm location**. This allows the dashboard and crop recommendation page to use it later; the farmer can clear it through browser site storage.
- Open-Meteo forecasts are weather-model guidance. They are not station observations or severe-weather alert feeds.

## Advisory thresholds

The service produces screening signals from the returned forecast, not confirmed crop conditions:

- Heat: current or forecast maximum temperature at or above 35°C prompts crop and root-zone monitoring.
- Rain planning: any daily rain probability at or above 60% advises reviewing irrigation and field access.
- Heavy rainfall: daily precipitation of at least 10 mm prompts caution about surface fertilizer timing; follow local recommendations and product labels.
- Wind: forecast maximum wind at or above 30 km/h prompts securing light structures and avoiding wind-sensitive operations.
- Disease-favorable weather: at least four of the next 24 hourly values with humidity at or above 85% plus rain chance at or above 40% or a wet-weather code prompts scouting. It does not diagnose a disease.
- Irrigation: low farmer-entered soil moisture (below 25%) with low forecast rain chance prompts checking root-zone moisture before deciding to irrigate. Without soil moisture, the advisory asks for a field check.
- Separate crop weather screening counts forecast days at or above 35°C and nights below 5°C. These are broad stress flags, not crop-specific temperature optima, suitability probabilities, planting advice, or yield estimates. Crop and growth stage are labeled as context only; there is no validated crop-stage rule database.
- Farmer-entered soil pH is displayed as contextual information and does not change the weather thresholds. Soil moisture affects only the irrigation screening wording.

Thresholds are simple, documented heuristics and need agronomist review before use as localized recommendations. Forecast risk indicators do not replace local agricultural extension guidance.

## Crop recommendation boundary

The existing Random Forest model and its original seven fields (`N`, `P`, `K`, temperature, humidity, pH and rainfall) are unchanged. After its response, AgriSmart may fetch a separate weather context using an explicitly selected/saved farm location. Weather failure does not invalidate or alter the trained model result.

## Android reuse

React Native + Expo can call the same FastAPI routes. Use `expo-location` to request foreground permission and GPS coordinates after a clear user action, provide manual place search through `/weather/geocode`, and store a farm location only after explicit consent. Do not ship weather provider credentials (none are needed for this public endpoint) or persist precise coordinates without the farmer's choice. Render the `current`, `hourly`, `daily`, and `advisory` response sections with native components.

## Sources

- Open-Meteo Forecast API: https://open-meteo.com/en/docs
- Open-Meteo Geocoding API: https://open-meteo.com/en/docs/geocoding-api
- OpenStreetMap Nominatim reverse API usage policy: https://operations.osmfoundation.org/policies/nominatim/
