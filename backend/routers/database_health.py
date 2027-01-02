"""A database-only readiness check separate from the existing service health route."""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

router = APIRouter()


@router.get("/health/database", responses={503: {"description": "Database is not ready."}})
def database_health(request: Request):
    database = request.app.state.database
    status = request.app.state.database_status
    if database is not None:
        try:
            status = database.readiness()
        except SQLAlchemyError:
            status = "unavailable"
    return JSONResponse({"status": status}, status_code=200 if status == "ready" else 503)
