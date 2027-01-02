"""FastAPI application entry point used by Uvicorn."""

from contextlib import asynccontextmanager
import asyncio

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import get_cors_origins, get_security_settings
from database.session import load_application_database
from request_limits import RATE_LIMIT_RESPONSE, RateLimiter, RequestLimitsMiddleware
from services.disease_worker import DiseaseWorker


def create_app():
    # Reject invalid CORS configuration before loading model or dataset artifacts.
    allowed_origins = get_cors_origins()
    settings = get_security_settings()

    from routers import inference, system, advisory, database_health, transcription, weather

    @asynccontextmanager
    async def lifespan(application):
        worker = DiseaseWorker(settings.disease_workers)
        voice_worker = DiseaseWorker(settings.transcription_workers)
        application.state.disease_worker = worker
        application.state.transcription_worker = voice_worker
        application.state.transcription_budget = RateLimiter(86_400, 1)
        database, database_status = load_application_database()
        application.state.database = database
        application.state.database_status = database_status
        try:
            yield
        finally:
            try:
                await voice_worker.close()
            finally:
                try:
                    await worker.close()
                finally:
                    if database is not None:
                        await asyncio.to_thread(database.close)

    application = FastAPI(
        title="Smart Crop Advisory System",
        description="AI-Based Smart Agriculture Platform",
        version="1.1.0",
        lifespan=lifespan,
    )
    application.state.security_settings = settings
    application.add_middleware(RequestLimitsMiddleware, settings=settings)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Retry-After"],
    )
    application.include_router(system.router)
    application.include_router(database_health.router)
    application.include_router(weather.router, responses={429: RATE_LIMIT_RESPONSE})
    application.include_router(inference.router)
    application.include_router(advisory.router)
    application.include_router(transcription.router)
    return application


app = create_app()
