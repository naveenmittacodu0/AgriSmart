"""Validate the three local PostgreSQL connection targets without revealing secrets."""

from dataclasses import dataclass
import os
from pathlib import Path
import re

from dotenv import dotenv_values
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

BACKEND_DIR = Path(__file__).resolve().parent.parent


class DatabaseConfigurationError(ValueError):
    """A safe message for an absent or invalid connection setting."""


@dataclass(frozen=True)
class DatabaseTarget:
    variable: str
    database: str
    role: str
    env_file: str


APPLICATION = DatabaseTarget("DATABASE_URL", "agrismart", "agrismart_app", ".env")
MIGRATION = DatabaseTarget("MIGRATION_DATABASE_URL", "agrismart", "agrismart_migrator", ".env.migrations")
TEST = DatabaseTarget("TEST_DATABASE_URL", "agrismart_test", "agrismart_test_owner", ".env.test")


def parse_database_url(raw: str, target: DatabaseTarget) -> URL:
    try:
        if any(char.isspace() or ord(char) < 32 for char in raw) or re.search(r"%(?![0-9a-fA-F]{2})", raw):
            raise ValueError
        url = make_url(raw)
        if (
            url.drivername != "postgresql+psycopg"
            or url.username != target.role
            or url.database != target.database
            or url.host not in {"localhost", "127.0.0.1", "::1"}
            or not url.password
            or url.password == "REPLACE_ME"
            or "\x00" in url.password
            or url.query
            or (url.port is not None and not 1 <= url.port <= 65535)
        ):
            raise ValueError
    except (ArgumentError, ValueError, TypeError):
        raise DatabaseConfigurationError(f"{target.variable} is invalid for the local AgriSmart database.") from None
    return url.set(host="127.0.0.1" if url.host == "localhost" else url.host, port=url.port or 5432)


def load_database_url(target: DatabaseTarget, *, read_env_file: bool = False) -> URL | None:
    raw = os.environ.get(target.variable)
    if raw is None and read_env_file:
        try:
            raw = dotenv_values(BACKEND_DIR / ".env", interpolate=False).get(target.variable)
            if raw is None and target.env_file != ".env":
                raw = dotenv_values(BACKEND_DIR / target.env_file, interpolate=False).get(target.variable)
        except OSError:
            raise DatabaseConfigurationError(f"{target.variable} could not be read.") from None
    return parse_database_url(raw, target) if raw else None


def connection_options(url: URL) -> dict[str, str | int | None]:
    return {
        "hostaddr": url.host,
        "connect_timeout": 3,
        "options": "-csearch_path=public -cstatement_timeout=5000",
    }
