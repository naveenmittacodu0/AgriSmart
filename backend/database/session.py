"""Create an optional pool at startup and scope synchronous sessions to transactions."""

from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import URL
from sqlalchemy.exc import InvalidRequestError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from database.configuration import APPLICATION, DatabaseConfigurationError, connection_options, load_database_url

IDENTITY_CHECK = """
SELECT current_database(), current_user,
       NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
FROM pg_catalog.pg_roles
WHERE rolname = current_user
"""


class Database:
    def __init__(self, url: URL):
        self.engine = create_engine(
            url, pool_size=2, max_overflow=0, pool_timeout=2, pool_pre_ping=True,
            hide_parameters=True, connect_args=connection_options(url),
        )
        self.transaction = sessionmaker(self.engine, expire_on_commit=False).begin

        @event.listens_for(self.engine, "connect")
        def check_identity(connection, _record):
            with connection.cursor() as cursor:
                cursor.execute(IDENTITY_CHECK)
                identity = cursor.fetchone()
            connection.rollback()
            if identity != (url.database, url.username, True):
                raise InvalidRequestError("Unexpected AgriSmart database identity.")

    def readiness(self) -> str:
        with self.engine.connect() as connection:
            exists = connection.scalar(text("SELECT pg_catalog.to_regclass('public.users') IS NOT NULL"))
        return "ready" if exists else "not_initialized"

    def close(self) -> None:
        self.engine.dispose()


def load_application_database() -> tuple[Database | None, str]:
    try:
        url = load_database_url(APPLICATION, read_env_file=True)
        return (Database(url), "configured") if url else (None, "not_configured")
    except (DatabaseConfigurationError, SQLAlchemyError):
        return None, "invalid_configuration"


def get_db_session(request: Request):
    database = request.app.state.database
    if database is None:
        raise HTTPException(503, "Database is unavailable.")
    try:
        with database.transaction() as session:
            yield session
    except SQLAlchemyError:
        raise HTTPException(503, "Database operation failed.") from None


DbSession = Annotated[Session, Depends(get_db_session, scope="function")]
