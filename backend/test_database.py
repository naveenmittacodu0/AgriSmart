"""Deterministic database configuration, session, readiness, and SQL review tests."""

from argparse import Namespace
from contextlib import contextmanager
from io import StringIO
import os
import unittest
from unittest.mock import Mock, patch

from alembic import command
from alembic.config import Config
from alembic.util import CommandError
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from database.configuration import (
    APPLICATION, BACKEND_DIR, MIGRATION, TEST, DatabaseConfigurationError,
    load_database_url, parse_database_url,
)
from database.models import User
from database.session import DbSession
from main import create_app

APP_URL = "postgresql+psycopg://agrismart_app:unit%40test%2F%25%20%3F%23@localhost:5432/agrismart"
TEST_URL = "postgresql+psycopg://agrismart_test_owner:test-only@127.0.0.1:5432/agrismart_test"


class DatabaseConfigurationTests(unittest.TestCase):
    def test_valid_url_decodes_special_password_characters_and_normalizes_host(self):
        url = parse_database_url(APP_URL, APPLICATION)
        self.assertEqual((url.host, url.port, url.database), ("127.0.0.1", 5432, "agrismart"))
        self.assertEqual(url.password, "unit@test/% ?#")
        self.assertNotIn("unit", repr(url))

    def test_rejects_placeholders_remote_targets_and_connection_overrides_safely(self):
        invalid = (
            APP_URL.replace("agrismart_app", "postgres"), APP_URL.replace("localhost", "db.example.invalid"),
            APP_URL.replace(":5432", ":65536"), APP_URL.replace("/agrismart", "/other"),
            APP_URL.replace("postgresql+psycopg", "postgresql"),
            APP_URL + "?dbname=other", APP_URL + "?hostaddr=192.0.2.1",
            APP_URL.replace("unit%40test%2F%25%20%3F%23", "REPLACE_ME"),
            APP_URL.replace("%40", "%XX"), APP_URL.replace("%40", "%00"),
        )
        for value in invalid:
            with self.subTest(target=invalid.index(value)):
                with self.assertRaises(DatabaseConfigurationError) as failure:
                    parse_database_url(value, APPLICATION)
                self.assertNotIn("unit", str(failure.exception))
                self.assertNotIn("postgresql://", str(failure.exception))

    def test_test_and_migration_targets_are_isolated(self):
        self.assertEqual(parse_database_url(TEST_URL, TEST).database, "agrismart_test")
        for raw, target in ((APP_URL, TEST), (TEST_URL, APPLICATION), (TEST_URL, MIGRATION), (APP_URL, MIGRATION)):
            with self.assertRaises(DatabaseConfigurationError):
                parse_database_url(raw, target)
        with (
            patch.dict(os.environ, {"DATABASE_URL": APP_URL}, clear=True),
            patch("database.configuration.dotenv_values", side_effect=[{}, {TEST.variable: TEST_URL}]) as dotenv,
        ):
            self.assertEqual(load_database_url(TEST, read_env_file=True).database, "agrismart_test")
            self.assertEqual([call.args[0] for call in dotenv.call_args_list],
                             [BACKEND_DIR / ".env", BACKEND_DIR / ".env.test"])

    def test_shared_env_file_supplies_credentials_for_each_target(self):
        migration_url = APP_URL.replace(APPLICATION.role, MIGRATION.role)
        settings = {APPLICATION.variable: APP_URL, MIGRATION.variable: migration_url, TEST.variable: TEST_URL}
        with patch.dict(os.environ, {}, clear=True):
            for target in (APPLICATION, MIGRATION, TEST):
                with patch("database.configuration.dotenv_values", return_value=settings) as dotenv:
                    self.assertEqual(load_database_url(target, read_env_file=True).username, target.role)
                    dotenv.assert_called_once_with(BACKEND_DIR / ".env", interpolate=False)

    def test_model_normalizes_email_on_assignment(self):
        user = User(email="  Farmer@EXAMPLE.INVALID ", password_hash="$unit-test-only$")
        self.assertEqual(user.email, "farmer@example.invalid")
        user.email = " Next@Example.Invalid "
        self.assertEqual(user.email, "next@example.invalid")


class DatabaseReadinessTests(unittest.TestCase):
    def test_missing_and_invalid_configuration_leave_original_health_available(self):
        for raw, expected in (("", "not_configured"), ("broken secret details", "invalid_configuration")):
            with patch.dict(os.environ, {"DATABASE_URL": raw}), TestClient(create_app()) as client:
                self.assertEqual(client.get("/health").status_code, 200)
                result = client.get("/health/database")
                self.assertEqual((result.status_code, result.json()), (503, {"status": expected}))

    def test_readiness_is_checked_only_on_demand_and_errors_are_redacted(self):
        error = OperationalError("a statement", {"token": "private-secret"}, Exception("private connection string"))
        with (
            patch.dict(os.environ, {"DATABASE_URL": APP_URL}),
            patch("database.session.Database.readiness", side_effect=[error, "not_initialized", "ready"]) as probe,
            TestClient(create_app()) as client,
        ):
            self.assertEqual(client.get("/health").status_code, 200)
            probe.assert_not_called()
            failed = client.get("/health/database")
            self.assertEqual((failed.status_code, failed.json()), (503, {"status": "unavailable"}))
            self.assertNotIn("private", failed.text)
            pending = client.get("/health/database")
            self.assertEqual((pending.status_code, pending.json()), (503, {"status": "not_initialized"}))
            ready = client.get("/health/database")
            self.assertEqual((ready.status_code, ready.json()), (200, {"status": "ready"}))

    def test_dependency_cleans_up_and_aborts_transactions_before_response(self):
        events = []
        session = Mock()
        database = Mock()

        @contextmanager
        def transaction():
            try:
                yield session
                events.append("commit")
            except Exception:
                events.append("rollback")
                raise
            finally:
                events.append("closed")

        database.transaction.side_effect = transaction
        app = create_app()

        @app.get("/fixture/{fail}")
        def fixture(fail: bool, db: DbSession):
            self.assertIs(db, session)
            if fail:
                raise HTTPException(409, "Fixture conflict.")
            return {"ok": True}

        with patch("main.load_application_database", return_value=(database, "configured")), TestClient(app) as client:
            self.assertEqual(client.get("/fixture/false").status_code, 200)
            self.assertEqual(events, ["commit", "closed"])
            self.assertEqual(client.get("/fixture/true").status_code, 409)
            self.assertEqual(events, ["commit", "closed", "rollback", "closed"])
            session.assert_not_called()
        database.close.assert_called_once()


class MigrationSqlTests(unittest.TestCase):
    def test_offline_upgrade_sql_uses_guarded_target_and_one_unique_email_constraint(self):
        for target, db, role in (("app", MIGRATION.database, MIGRATION.role), ("test", TEST.database, TEST.role)):
            output = StringIO()
            cfg = Config(str(BACKEND_DIR / "alembic.ini"), output_buffer=output, cmd_opts=Namespace(x=[f"target={target}"]))
            with patch("database.configuration.dotenv_values") as dotenv:
                command.upgrade(cfg, "head", sql=True)
            dotenv.assert_not_called()
            sql = output.getvalue()
            self.assertIn(f"current_database() <> '{db}'", sql)
            self.assertIn(f"current_user <> '{role}'", sql)
            self.assertIn("CREATE TABLE public.users", sql)
            self.assertIn("TIMESTAMP WITH TIME ZONE", sql)
            self.assertEqual(sql.count("UNIQUE (email)"), 1)
            self.assertEqual("TO agrismart_app" in sql, target == "app")

    def test_unknown_target_stops_before_connecting_or_generating_sql(self):
        config = Config(str(BACKEND_DIR / "alembic.ini"), cmd_opts=Namespace(x=["target=other"]))
        with self.assertRaisesRegex(CommandError, "target=app"):
            command.upgrade(config, "head")
