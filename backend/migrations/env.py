"""Run migrations against an explicitly checked local AgriSmart target."""

from alembic import context
from alembic.script import ScriptDirectory
from alembic.util import CommandError
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

from database.configuration import MIGRATION, TEST, DatabaseConfigurationError, connection_options, load_database_url
from database.models import Base
from database.session import IDENTITY_CHECK

targets = {"app": MIGRATION, "test": TEST}
args = context.get_x_argument(as_dictionary=True)
target = targets.get(args.get("target", "app"))
if target is None or args.keys() - {"target"}:
    raise CommandError("Use -x target=app or -x target=test.")
context.config.attributes["agrismart_database"] = target.database

PUBLIC_RELATIONS = """
SELECT relname, relkind FROM pg_catalog.pg_class
JOIN pg_catalog.pg_namespace ON relnamespace = pg_namespace.oid
WHERE nspname = 'public' AND relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
"""
OTHER_SCHEMAS = """
SELECT EXISTS (
    SELECT FROM pg_catalog.pg_namespace
    WHERE nspname NOT IN ('public', 'information_schema') AND left(nspname, 3) <> 'pg_'
)
"""


def validate_schema(connection):
    if connection.execute(text(IDENTITY_CHECK)).one_or_none() != (target.database, target.role, True):
        raise CommandError("Connected database or role does not match the selected AgriSmart migration target.")
    relations = dict(connection.execute(text(PUBLIC_RELATIONS)).all())
    if connection.scalar(text(OTHER_SCHEMAS)) or any(
        name not in {"users", "alembic_version"} or kind != "r" for name, kind in relations.items()
    ):
        raise CommandError("Unexpected schema objects. Review the AgriSmart database before migrating.")
    heads = context.get_context().get_current_heads()
    revisions = {item.revision for item in ScriptDirectory.from_config(context.config).walk_revisions()}
    if len(heads) > 1 or set(heads) - revisions or bool(heads) != ("users" in relations):
        raise CommandError("AgriSmart schema and migration history disagree. Review before migrating.")


def run_offline():
    context.configure(dialect_name="postgresql", target_metadata=Base.metadata,
                      version_table_schema="public", literal_binds=True)
    with context.begin_transaction():
        context.execute(f"""
DO $agrismart_target$
BEGIN
    IF current_database() <> '{target.database}' OR current_user <> '{target.role}'
       OR inet_server_addr() IS NULL
       OR inet_server_addr() NOT IN (inet '127.0.0.1', inet '::1') THEN
        RAISE EXCEPTION 'Unexpected AgriSmart migration target';
    END IF;
END
$agrismart_target$""")
        context.run_migrations()


def run_online():
    try:
        url = load_database_url(target, read_env_file=True)
    except DatabaseConfigurationError as error:
        raise CommandError(str(error)) from None
    if url is None:
        raise CommandError(f"Set {target.variable} for the selected AgriSmart target.")
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True, connect_args=connection_options(url))
    try:
        with engine.begin() as connection:
            # Serialize migration preflight and DDL for the database selected by Alembic.
            connection.execute(text("SELECT pg_catalog.pg_advisory_xact_lock(510001)"))
            context.configure(connection=connection, target_metadata=Base.metadata, version_table_schema="public")
            validate_schema(connection)
            with context.begin_transaction():
                context.run_migrations()
    except SQLAlchemyError:
        raise CommandError("PostgreSQL migration failed. Check the local connection, permissions, and schema.") from None
    finally:
        engine.dispose()


if context.is_offline_mode():
    run_offline()
else:
    run_online()
