"""Explicit live PostgreSQL checks. Test writes are rolled back in agrismart_test."""

import unittest
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from database.configuration import APPLICATION, TEST, load_database_url
from database.models import User
from database.session import Database


class PostgresIntegrationTests(unittest.TestCase):
    def open_database(self, target):
        url = load_database_url(target, read_env_file=True)
        self.assertIsNotNone(url, f"Set {target.variable} before running the live checks.")
        database = Database(url)
        self.addCleanup(database.close)
        try:
            status = database.readiness()
        except SQLAlchemyError:
            self.fail(f"Could not check PostgreSQL readiness for {target.variable}.")
        self.assertEqual(status, "ready", f"Run Alembic for {target.database} first.")
        return database

    def test_application_can_use_users_without_schema_or_migration_privileges(self):
        database = self.open_database(APPLICATION)
        with database.engine.connect() as connection:
            access = connection.execute(text("""
                SELECT has_schema_privilege(current_user, 'public', 'USAGE'),
                       has_schema_privilege(current_user, 'public', 'CREATE'),
                       has_database_privilege(current_user, current_database(), 'TEMPORARY'),
                       has_database_privilege(current_user, 'agrismart_test', 'CONNECT'),
                       has_table_privilege(current_user, 'public.users', 'SELECT'),
                       has_table_privilege(current_user, 'public.users', 'INSERT'),
                       has_table_privilege(current_user, 'public.users', 'UPDATE'),
                       has_table_privilege(current_user, 'public.users', 'DELETE'),
                       has_table_privilege(current_user, 'public.alembic_version', 'UPDATE')
            """)).one()
            self.assertEqual(access, (True, False, False, False, True, True, True, False, False))

    def test_user_model_constraints_and_rollback_in_test_database(self):
        database = self.open_database(TEST)
        email = f"phase5a-{uuid4().hex}@example.invalid"
        with database.engine.connect() as connection:
            transaction = connection.begin()
            try:
                row = connection.execute(User.__table__.insert().values(
                    email=email, password_hash='integration-fixture',
                ).returning(User.id, User.is_active, User.created_at)).one()
                self.assertIsNotNone(row.id)
                self.assertTrue(row.is_active)
                self.assertIsNotNone(row.created_at.tzinfo)

                with self.assertRaises(IntegrityError), connection.begin_nested():
                    connection.execute(User.__table__.insert().values(
                        email=email, password_hash='duplicate-fixture',
                    ))
            finally:
                transaction.rollback()

            remaining = connection.scalar(text("SELECT count(*) FROM public.users WHERE email = :email"),
                                          {"email": email})
            self.assertEqual(remaining, 0)
