"""Filesystem paths and environment settings for the backend."""

import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent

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
