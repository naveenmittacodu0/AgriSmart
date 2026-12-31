"""Filesystem paths and environment settings for the backend."""

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_DISEASE_BODY_BYTES = MAX_IMAGE_BYTES + 64 * 1024
MAX_AUDIO_BYTES = 2 * 1024 * 1024
MAX_AUDIO_BODY_BYTES = MAX_AUDIO_BYTES + 16 * 1024
DEFAULT_IMAGE_MAX_DIMENSION = 8000
DEFAULT_IMAGE_MAX_PIXELS = 24_000_000

DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://agri-smart-hazel-ten.vercel.app",
)


def get_cors_origins():
    configured_cors_origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "").split(",")
        if origin.strip()
    ]
    if "*" in configured_cors_origins:
        raise ValueError("CORS_ORIGINS must contain explicit origins, not a wildcard.")
    return list(dict.fromkeys(configured_cors_origins or DEFAULT_CORS_ORIGINS))


def get_groq_settings():
    return os.getenv("GROQ_API_KEY"), os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")


def get_groq_transcription_model():
    return os.getenv("GROQ_TRANSCRIPTION_MODEL", "whisper-large-v3-turbo")


def positive_env_int(name, default):
    try:
        value = int(os.getenv(name, str(default)))
        if value > 0:
            return value
    except ValueError:
        pass
    raise ValueError(f"{name} must be a positive integer.")


@dataclass(frozen=True)
class SecuritySettings:
    image_max_dimension: int
    image_max_pixels: int
    disease_workers: int
    upload_timeout_seconds: int
    rate_window_seconds: int
    rate_max_entries: int
    disease_requests: int
    assistant_requests: int
    weather_requests: int
    transcription_requests: int
    transcription_daily_budget: int
    transcription_workers: int
    transcription_upload_timeout_seconds: int


def get_security_settings():
    return SecuritySettings(
        image_max_dimension=positive_env_int("DISEASE_IMAGE_MAX_DIMENSION", DEFAULT_IMAGE_MAX_DIMENSION),
        image_max_pixels=positive_env_int("DISEASE_IMAGE_MAX_PIXELS", DEFAULT_IMAGE_MAX_PIXELS),
        disease_workers=positive_env_int("DISEASE_WORKERS", 1),
        upload_timeout_seconds=positive_env_int("DISEASE_UPLOAD_TIMEOUT_SECONDS", 30),
        rate_window_seconds=positive_env_int("API_RATE_WINDOW_SECONDS", 60),
        rate_max_entries=positive_env_int("API_RATE_MAX_ENTRIES", 4096),
        disease_requests=positive_env_int("API_RATE_DISEASE_REQUESTS", 20),
        assistant_requests=positive_env_int("API_RATE_ASSISTANT_REQUESTS", 12),
        weather_requests=positive_env_int("API_RATE_WEATHER_REQUESTS", 90),
        transcription_requests=positive_env_int("API_RATE_TRANSCRIPTION_REQUESTS", 4),
        transcription_daily_budget=positive_env_int("TRANSCRIPTION_DAILY_BUDGET", 30),
        transcription_workers=positive_env_int("TRANSCRIPTION_WORKERS", 2),
        transcription_upload_timeout_seconds=positive_env_int("TRANSCRIPTION_UPLOAD_TIMEOUT_SECONDS", 15),
    )
