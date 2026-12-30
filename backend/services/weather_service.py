"""Open-Meteo access with bounded in-memory caching and no location persistence."""
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from threading import Lock
from time import monotonic, perf_counter, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json
import logging
import socket


WEATHER_TTL_SECONDS = 15 * 60
WEATHER_STALE_SECONDS = 6 * 60 * 60
WEATHER_RATE_LIMIT_COOLDOWN_SECONDS = 60
WEATHER_MAX_COOLDOWNS = 1024
GEOCODE_TTL_SECONDS = 24 * 60 * 60
_cache = {}
_cache_lock = Lock()
_weather_inflight = {}
_weather_cooldowns = {}
_weather_provider_cooldown_until = 0.0
_weather_provider_request_lock = Lock()
_reverse_lock = Lock()
_last_reverse_call = 0.0
logger = logging.getLogger(__name__)


class WeatherProviderError(Exception):
    def __init__(self, message, status_code=None, retry_after_seconds=None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after_seconds = retry_after_seconds


def _parse_retry_after(value):
    if not value:
        return None
    try:
        return max(0.0, float(value.strip()))
    except (TypeError, ValueError):
        try:
            retry_time = parsedate_to_datetime(value)
            if retry_time.tzinfo is None:
                retry_time = retry_time.replace(tzinfo=timezone.utc)
            return max(0.0, (retry_time - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return None


def _prune_weather_cooldowns_locked(now):
    """Remove expired entries and bound retained per-location cooldowns.

    The caller must hold _cache_lock.
    """
    for key, cooldown_until in tuple(_weather_cooldowns.items()):
        if cooldown_until <= now:
            _weather_cooldowns.pop(key, None)
    overflow = len(_weather_cooldowns) - WEATHER_MAX_COOLDOWNS
    if overflow > 0:
        oldest = sorted(_weather_cooldowns, key=_weather_cooldowns.__getitem__)[:overflow]
        for key in oldest:
            _weather_cooldowns.pop(key, None)


def _request_json(url, timeout=8):
    request = Request(url, headers={"User-Agent": "AgriSmart/1.0 weather-advisory"})
    provider = "Nominatim" if url.startswith("https://nominatim.openstreetmap.org/") else "Open-Meteo"
    started = perf_counter()
    try:
        with urlopen(request, timeout=timeout) as response:
            if response.status != 200:
                duration_ms = round((perf_counter() - started) * 1000)
                logger.warning("provider_request provider=%s category=http_error status_code=%s duration_ms=%s", provider, response.status, duration_ms)
                raise WeatherProviderError("Weather provider returned an unsuccessful response.")
            try:
                data = json.loads(response.read().decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError):
                duration_ms = round((perf_counter() - started) * 1000)
                logger.warning("provider_request provider=%s category=invalid_json status_code=%s duration_ms=%s", provider, response.status, duration_ms)
                raise WeatherProviderError("Weather provider returned invalid JSON.") from None
            if not isinstance(data, dict):
                duration_ms = round((perf_counter() - started) * 1000)
                logger.warning("provider_request provider=%s category=invalid_json status_code=%s duration_ms=%s", provider, response.status, duration_ms)
                raise WeatherProviderError("Weather provider returned an invalid response.")
            duration_ms = round((perf_counter() - started) * 1000)
            logger.info("provider_request provider=%s category=success status_code=%s duration_ms=%s", provider, response.status, duration_ms)
            return data
    except HTTPError as error:
        duration_ms = round((perf_counter() - started) * 1000)
        logger.warning("provider_request provider=%s category=http_error status_code=%s duration_ms=%s", provider, error.code, duration_ms)
        retry_after = _parse_retry_after(error.headers.get("Retry-After") if error.headers else None) if error.code == 429 else None
        raise WeatherProviderError("Weather provider is temporarily unavailable.", status_code=error.code, retry_after_seconds=retry_after) from error
    except (TimeoutError, socket.timeout) as error:
        duration_ms = round((perf_counter() - started) * 1000)
        logger.warning("provider_request provider=%s category=timeout status_code=none duration_ms=%s", provider, duration_ms)
        raise WeatherProviderError("Weather provider is temporarily unavailable.") from error
    except URLError as error:
        duration_ms = round((perf_counter() - started) * 1000)
        category = "connection"
        if isinstance(error.reason, socket.gaierror):
            category = "dns"
        logger.warning("provider_request provider=%s category=%s status_code=none duration_ms=%s", provider, category, duration_ms)
        raise WeatherProviderError("Weather provider is temporarily unavailable.") from error
    except OSError as error:
        duration_ms = round((perf_counter() - started) * 1000)
        logger.warning("provider_request provider=%s category=connection status_code=none duration_ms=%s", provider, duration_ms)
        raise WeatherProviderError("Weather provider is temporarily unavailable.") from error
    except ValueError as error:
        duration_ms = round((perf_counter() - started) * 1000)
        logger.warning("provider_request provider=%s category=invalid_json status_code=none duration_ms=%s", provider, duration_ms)
        raise WeatherProviderError("Weather provider returned invalid JSON.") from error
    except WeatherProviderError:
        raise
    except Exception as error:
        duration_ms = round((perf_counter() - started) * 1000)
        logger.error("provider_request provider=%s category=unexpected status_code=none duration_ms=%s error_type=%s", provider, duration_ms, type(error).__name__)
        raise WeatherProviderError("Weather provider is temporarily unavailable.") from error


def search_locations(query):
    query = query.strip()
    if len(query) < 2:
        return []
    key = ("geocode", query.casefold())
    now = monotonic()
    with _cache_lock:
        item = _cache.get(key)
        if item and now - item[0] < GEOCODE_TTL_SECONDS:
            return item[1]
    params = urlencode({"name": query, "count": 5, "language": "en", "format": "json"})
    data = _request_json(f"https://geocoding-api.open-meteo.com/v1/search?{params}")
    entries = data.get("results", [])
    if not isinstance(entries, list):
        raise WeatherProviderError("Location provider returned an invalid response.")
    locations = [
        {
            "name": entry.get("name", "Unknown location"),
            "admin1": entry.get("admin1"),
            "country": entry.get("country"),
            "latitude": entry.get("latitude"),
            "longitude": entry.get("longitude"),
            "timezone": entry.get("timezone"),
            "source": "Open-Meteo",
        }
        for entry in entries
        if isinstance(entry, dict) and isinstance(entry.get("latitude"), (int, float)) and isinstance(entry.get("longitude"), (int, float))
    ]
    with _cache_lock:
        _cache[key] = (now, locations)
    return locations


def reverse_geocode(latitude, longitude):
    """Resolve a nearby OSM place without retaining the original GPS fix."""
    global _last_reverse_call
    key = ("reverse", round(latitude, 3), round(longitude, 3))
    coordinates = {"latitude": latitude, "longitude": longitude}
    with _reverse_lock:
        with _cache_lock:
            item = _cache.get(key)
            if item and monotonic() - item[0] < GEOCODE_TTL_SECONDS:
                return {**item[1], **coordinates}
        try:
            wait_for = 1.05 - (monotonic() - _last_reverse_call)
            if wait_for > 0:
                sleep(wait_for)
            _last_reverse_call = monotonic()
            params = urlencode({"format": "jsonv2", "lat": key[1], "lon": key[2], "zoom": 16, "addressdetails": 1})
            data = _request_json(f"https://nominatim.openstreetmap.org/reverse?{params}")
        except WeatherProviderError as error:
            status = "not_found" if error.status_code == 404 else "provider_unavailable"
            return {**coordinates, "name": None, "admin1": None, "country": None,
                    "source": "coordinates", "lookup_status": status}

        address = data.get("address")
        if not isinstance(address, dict):
            address = {}

        def first(*parts):
            for part in parts:
                value = address.get(part)
                if isinstance(value, str) and value.strip():
                    return value.strip()
            return None

        village = first("village", "hamlet")
        town = first("town")
        locality = first("locality", "neighbourhood", "quarter", "suburb", "city_district", "isolated_dwelling")
        city = first("city", "municipality")
        district = first("district", "state_district", "county")
        state = first("state")
        country = first("country")
        name = village or locality or town or city or district or state or country
        result = {"name": name, "village": village, "town": town, "locality": locality,
                  "city": city, "district": district, "state": state, "admin1": state, "country": country,
                  "source": "OpenStreetMap" if name else "coordinates",
                  "lookup_status": "resolved" if name else "not_found"}
        with _cache_lock:
            _cache[key] = (monotonic(), result)
        return {**result, **coordinates}


def _weather_url(latitude, longitude):
    params = urlencode({
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m",
        "hourly": "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m",
        "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,weather_code,sunrise,sunset",
        "forecast_days": 7,
        "timezone": "auto",
    })
    return f"https://api.open-meteo.com/v1/forecast?{params}"


def _load_weather(latitude, longitude, key):
    global _weather_provider_cooldown_until
    now = monotonic()
    with _cache_lock:
        _prune_weather_cooldowns_locked(now)
        item = _cache.get(key)
        if item and now - item[0] < WEATHER_TTL_SECONDS:
            return {**item[1], "cache": "fresh"}
        stale = item if item and now - item[0] < WEATHER_STALE_SECONDS else None
        cooldown_until = _weather_cooldowns.get(key, 0.0)
        provider_cooldown_until = _weather_provider_cooldown_until
        if provider_cooldown_until > now or cooldown_until > now:
            wait_until = max(provider_cooldown_until, cooldown_until)
            if stale:
                logger.info("weather_cache provider=Open-Meteo category=stale_during_cooldown")
                return {**stale[1], "cache": "stale"}
            raise WeatherProviderError("Weather provider is temporarily rate-limited.", status_code=429, retry_after_seconds=wait_until - now)
        if provider_cooldown_until:
            _weather_provider_cooldown_until = 0.0
        if cooldown_until:
            _weather_cooldowns.pop(key, None)
    request_started = perf_counter()
    try:
        data = _request_json(_weather_url(latitude, longitude))
        current = data.get("current")
        hourly = data.get("hourly")
        daily = data.get("daily")
        if (
            not isinstance(current, dict)
            or not isinstance(hourly, dict)
            or not isinstance(daily, dict)
            or not isinstance(hourly.get("time"), list)
            or not isinstance(daily.get("time"), list)
            or not isinstance(daily.get("temperature_2m_max"), list)
            or not isinstance(daily.get("temperature_2m_min"), list)
        ):
            duration_ms = round((perf_counter() - request_started) * 1000)
            logger.warning("provider_response provider=Open-Meteo category=missing_fields status_code=200 duration_ms=%s", duration_ms)
            raise WeatherProviderError("Weather provider returned incomplete weather data.")
        result = {
            "latitude": round(float(data.get("latitude", latitude)), 2),
            "longitude": round(float(data.get("longitude", longitude)), 2),
            "timezone": data.get("timezone"),
            "current": current,
            "hourly": hourly,
            "daily": daily,
            "units": {"current": data.get("current_units", {}), "hourly": data.get("hourly_units", {}), "daily": data.get("daily_units", {})},
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "source": "Open-Meteo",
            "cache": "live",
        }
        with _cache_lock:
            _cache[key] = (monotonic(), result)
            _weather_cooldowns.pop(key, None)
        duration_ms = round((perf_counter() - request_started) * 1000)
        logger.info("provider_response provider=Open-Meteo category=success status_code=200 duration_ms=%s", duration_ms)
        return result
    except WeatherProviderError as error:
        if error.status_code == 429:
            cooldown = error.retry_after_seconds
            if cooldown is None:
                cooldown = WEATHER_RATE_LIMIT_COOLDOWN_SECONDS
            with _cache_lock:
                now = monotonic()
                cooldown_until = now + cooldown
                _weather_cooldowns[key] = cooldown_until
                _weather_provider_cooldown_until = max(_weather_provider_cooldown_until, cooldown_until)
                _prune_weather_cooldowns_locked(now)
            if stale:
                logger.info("weather_cache provider=Open-Meteo category=stale_after_429")
                return {**stale[1], "cache": "stale"}
        if stale:
            return {**stale[1], "cache": "stale"}
        raise
    except Exception as error:
        duration_ms = round((perf_counter() - request_started) * 1000)
        logger.error("provider_response provider=Open-Meteo category=unexpected status_code=200 duration_ms=%s error_type=%s", duration_ms, type(error).__name__)
        if stale:
            return {**stale[1], "cache": "stale"}
        raise WeatherProviderError("Weather provider returned an invalid response.") from error


def get_weather(latitude, longitude):
    # Open-Meteo forecast grid is regional; key the temporary cache to a coarse
    # ~1 km cell and return only rounded coordinates from cached metadata.
    key = ("weather", round(float(latitude), 2), round(float(longitude), 2))
    with _cache_lock:
        inflight = _weather_inflight.get(key)
        if inflight is None:
            inflight = {"lock": Lock(), "users": 0}
            _weather_inflight[key] = inflight
        inflight["users"] += 1
    key_lock = inflight["lock"]
    key_lock.acquire()
    try:
        now = monotonic()
        with _cache_lock:
            item = _cache.get(key)
            if item and now - item[0] < WEATHER_TTL_SECONDS:
                return {**item[1], "cache": "fresh"}
        with _weather_provider_request_lock:
            return _load_weather(latitude, longitude, key)
    finally:
        key_lock.release()
        with _cache_lock:
            inflight["users"] -= 1
            if inflight["users"] == 0:
                _weather_inflight.pop(key, None)


def build_weather_advisory(weather, crop=None, growth_stage=None, soil_moisture=None, soil_ph=None):
    current = weather["current"]
    daily = weather["daily"]
    hourly = weather.get("hourly", {})
    highs = daily.get("temperature_2m_max", [])
    rain_chances = daily.get("precipitation_probability_max", [])
    rain_mm = daily.get("precipitation_sum", [])
    winds = daily.get("wind_speed_10m_max", [])
    alerts = []
    tips = []

    if current.get("temperature_2m") is not None and current["temperature_2m"] >= 35:
        alerts.append({"level": "watch", "topic": "Heat stress", "message": "Hot conditions are present. Check the crop and root-zone moisture more often, especially during sensitive growth stages."})
    elif highs and max(highs) >= 35:
        alerts.append({"level": "watch", "topic": "Heat ahead", "message": "A forecast day reaches 35°C or more. Monitor for heat stress and follow locally validated crop guidance."})

    if rain_chances and max((value or 0) for value in rain_chances) >= 60:
        alerts.append({"level": "info", "topic": "Rain planning", "message": "Rain is likely on at least one forecast day. Recheck field access and planned irrigation before work."})
    if rain_mm and max((value or 0) for value in rain_mm) >= 10:
        alerts.append({"level": "info", "topic": "Heavy rain window", "message": "At least 10 mm precipitation is forecast on a day. Consider delaying surface fertilizer applications until after heavy rain, following local recommendations."})
    if winds and max(winds) >= 30:
        alerts.append({"level": "watch", "topic": "Strong wind", "message": "Wind may exceed 30 km/h. Secure light structures and avoid spray or other wind-sensitive operations during strong gusts."})

    humid = hourly.get("relative_humidity_2m", [])
    rain_probability = hourly.get("precipitation_probability", [])
    weather_codes = hourly.get("weather_code", [])
    wet_hours = sum(1 for index, humidity in enumerate(humid[:24]) if humidity is not None and humidity >= 85 and (index < len(rain_probability) and (rain_probability[index] or 0) >= 40 or index < len(weather_codes) and weather_codes[index] in {51, 53, 55, 61, 63, 65, 80, 81, 82}))
    if wet_hours >= 4:
        alerts.append({"level": "info", "topic": "Disease-favorable weather", "message": "Several upcoming hours are humid and/or wet, which can favor some crop diseases. Scout plants for symptoms; this is a weather risk indicator, not a diagnosis."})

    if soil_moisture is not None and soil_moisture < 25 and (not rain_chances or max((value or 0) for value in rain_chances) < 40):
        tips.append("Reported soil moisture is low and forecast rain chance is limited. Check root-zone moisture before deciding whether to irrigate.")
    elif rain_mm and sum((value or 0) for value in rain_mm[:2]) >= 10:
        tips.append("Rain is forecast soon. Reassess irrigation plans against actual field moisture and local drainage conditions.")
    else:
        tips.append("Use the forecast alongside a field check; weather data alone cannot confirm root-zone moisture.")

    if not any(alert["topic"] in {"Rain planning", "Heavy rain window"} for alert in alerts):
        tips.append("For fertilizer timing, avoid applying before heavy rain unless local crop guidance recommends otherwise; follow the product label.")
    if crop:
        context = f" Weather context is for {crop}"
        if growth_stage:
            context += f" at {growth_stage} stage"
        context += ". Compare conditions with locally validated crop and stage guidance."
        tips.append(context)

    # Broad stress screening only; thresholds are not a crop-specific suitability model.
    suitability = {
        "crop": crop,
        "growth_stage": growth_stage,
        "assessment": "Weather stress screening only",
        "heat_days_35c_or_more": sum(1 for value in highs if value is not None and value >= 35),
        "cold_nights_below_5c": sum(1 for value in daily.get("temperature_2m_min", []) if value is not None and value < 5),
        "note": "These broad temperature flags do not estimate crop suitability or yield. They are not crop-specific thresholds; confirm with local agronomic guidance.",
    }
    return {
        "alerts": alerts,
        "tips": tips,
        "suitability": suitability,
        "soil_context": {
            "soil_moisture_percent": soil_moisture,
            "soil_ph": soil_ph,
            "note": "Farmer-entered soil values are contextual and not independently verified; soil pH does not alter these weather thresholds.",
        },
        "risk_note": "Weather alerts indicate conditions to monitor, not confirmed crop problems or disease diagnoses.",
    }
