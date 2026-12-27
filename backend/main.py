"""FastAPI application entry point used by Uvicorn."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_cors_origins


def create_app():
    # Reject invalid CORS configuration before loading model or dataset artifacts.
    allowed_origins = get_cors_origins()

    from routers import inference, system, advisory, weather

    application = FastAPI(
        title="Smart Crop Advisory System",
        description="AI-Based Smart Agriculture Platform",
        version="1.1.0",
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.include_router(system.router)
    application.include_router(weather.router)
    application.include_router(inference.router)
    application.include_router(advisory.router)
    return application


app = create_app()
