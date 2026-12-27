"""Forecast, geocoding, and weather advisory endpoints."""

from fastapi import APIRouter, HTTPException, Query

from schemas import WeatherAdvisoryInput
from services.weather_service import (
    WeatherProviderError,
    build_weather_advisory,
    get_weather,
    reverse_geocode,
    search_locations,
)

router = APIRouter()


@router.get("/weather/geocode")
def weather_geocode(q: str = Query(min_length=2, max_length=100)):
    try:
        return {"results": search_locations(q)}
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Location search is temporarily unavailable.") from error


@router.get("/weather/reverse-geocode")
def weather_reverse_geocode(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    return reverse_geocode(latitude, longitude)


@router.get("/weather")
def weather_forecast(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
):
    try:
        return get_weather(latitude, longitude)
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Weather data is temporarily unavailable.") from error


@router.post("/weather-advisory")
def weather_advisory(data: WeatherAdvisoryInput):
    try:
        weather = get_weather(data.latitude, data.longitude)
    except WeatherProviderError as error:
        raise HTTPException(status_code=502, detail="Weather data is temporarily unavailable for this advisory.") from error
    label = data.location_label or f"GPS coordinates {data.latitude:.3f}, {data.longitude:.3f}"
    return {
        "location": {"label": label, "latitude": data.latitude, "longitude": data.longitude},
        "weather": weather,
        "advisory": build_weather_advisory(weather, data.crop, data.growth_stage, data.soil_moisture, data.soil_ph),
    }
