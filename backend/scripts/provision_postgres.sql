\set ON_ERROR_STOP on

-- Run from the local postgres maintenance database as its existing administrator.
BEGIN;
DO $guard$
BEGIN
    IF current_database() <> 'postgres' OR current_user <> 'postgres'
       OR inet_server_addr() IS DISTINCT FROM inet '127.0.0.1' THEN
        RAISE EXCEPTION 'Run this script against the local postgres maintenance database as postgres.';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(510002);
    IF EXISTS (SELECT FROM pg_catalog.pg_database WHERE datname IN ('agrismart', 'agrismart_test'))
       OR EXISTS (
           SELECT FROM pg_catalog.pg_roles
           WHERE rolname IN ('agrismart_app', 'agrismart_migrator', 'agrismart_test_owner')
       ) THEN
        RAISE EXCEPTION 'An AgriSmart database or role already exists. Stop and inspect the existing state.';
    END IF;
END
$guard$;

SET LOCAL password_encryption = 'scram-sha-256';
CREATE ROLE agrismart_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE agrismart_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE agrismart_test_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
\password agrismart_app
\password agrismart_migrator
\password agrismart_test_owner
COMMIT;

CREATE DATABASE agrismart WITH OWNER agrismart_migrator TEMPLATE template0;
REVOKE ALL ON DATABASE agrismart FROM PUBLIC;
GRANT CONNECT ON DATABASE agrismart TO agrismart_app;

CREATE DATABASE agrismart_test WITH OWNER agrismart_test_owner TEMPLATE template0;
REVOKE ALL ON DATABASE agrismart_test FROM PUBLIC;

\connect agrismart
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO agrismart_app;

\connect agrismart_test
REVOKE ALL ON SCHEMA public FROM PUBLIC;
