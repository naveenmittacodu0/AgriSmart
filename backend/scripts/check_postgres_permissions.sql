\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply off
\endif

BEGIN;
\if :apply
\else
  SET TRANSACTION READ ONLY;
\endif
SET LOCAL search_path = pg_catalog;

DO $guard$
DECLARE
    expected_owner name := CASE current_database()
        WHEN 'agrismart' THEN 'agrismart_migrator'
        WHEN 'agrismart_test' THEN 'agrismart_test_owner'
    END;
BEGIN
    IF expected_owner IS NULL OR current_user NOT IN ('postgres', expected_owner)
       OR inet_server_addr() IS NULL
       OR inet_server_addr() NOT IN (inet '127.0.0.1', inet '::1') THEN
        RAISE EXCEPTION 'Connect over loopback as the expected AgriSmart database owner or postgres.';
    END IF;
    IF NOT EXISTS (
        SELECT FROM pg_database WHERE datname = current_database()
        AND pg_get_userbyid(datdba) = expected_owner
    ) OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'public')
      OR (SELECT count(*) FROM pg_roles WHERE rolname IN
          ('agrismart_app', 'agrismart_migrator', 'agrismart_test_owner')) <> 3 THEN
        RAISE EXCEPTION 'Expected AgriSmart owner, schema, or roles are missing.';
    END IF;
END
$guard$;

\if :apply
  -- Complete only ACL steps already specified by provisioning and the users migration.
  SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', datname)
  FROM pg_database
  WHERE datname = current_database() AND EXISTS (
      SELECT FROM aclexplode(coalesce(datacl, acldefault('d', datdba))) WHERE grantee = 0
  )
  \gexec

  SELECT 'REVOKE ALL ON SCHEMA public FROM PUBLIC'
  FROM pg_namespace
  WHERE nspname = 'public' AND EXISTS (
      SELECT FROM aclexplode(coalesce(nspacl, acldefault('n', nspowner))) WHERE grantee = 0
  )
  \gexec

  SELECT statement
  FROM (VALUES
      ('GRANT CONNECT ON DATABASE agrismart TO agrismart_app',
       has_database_privilege('agrismart_app', current_database(), 'CONNECT')),
      ('GRANT USAGE ON SCHEMA public TO agrismart_app',
       has_schema_privilege('agrismart_app', 'public', 'USAGE'))
  ) AS required(statement, granted)
  WHERE current_database() = 'agrismart' AND NOT granted
  \gexec

  SELECT format('GRANT %s ON TABLE public.users TO agrismart_app', privilege)
  FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE']) AS required(privilege)
  JOIN pg_class AS users ON users.oid = to_regclass('public.users')
  WHERE current_database() = 'agrismart' AND users.relkind = 'r'
    AND pg_get_userbyid(users.relowner) = 'agrismart_migrator'
    AND NOT has_table_privilege('agrismart_app', users.oid, privilege)
  \gexec
\endif

SELECT datname AS database, pg_get_userbyid(datdba) AS owner,
       coalesce(datacl, acldefault('d', datdba)) AS database_acl
FROM pg_database WHERE datname = current_database();

SELECT nspname AS schema, pg_get_userbyid(nspowner) AS owner,
       coalesce(nspacl, acldefault('n', nspowner)) AS schema_acl
FROM pg_namespace WHERE nspname = 'public';

SELECT rolname AS role, rolcanlogin AS login, rolinherit AS inherit,
       rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls AS elevated,
       ARRAY(SELECT pg_get_userbyid(roleid) FROM pg_auth_members WHERE member = roles.oid) AS memberships,
       has_database_privilege(oid, current_database(), 'CONNECT') AS db_connect,
       has_database_privilege(oid, current_database(), 'CREATE') AS db_create,
       has_database_privilege(oid, current_database(), 'TEMPORARY') AS db_temp,
       has_schema_privilege(oid, 'public', 'USAGE') AS schema_usage,
       has_schema_privilege(oid, 'public', 'CREATE') AS schema_create,
       has_table_privilege(oid, to_regclass('public.users'), 'SELECT') AS users_select,
       has_table_privilege(oid, to_regclass('public.users'), 'INSERT') AS users_insert,
       has_table_privilege(oid, to_regclass('public.users'), 'UPDATE') AS users_update,
       has_table_privilege(oid, to_regclass('public.users'), 'DELETE') AS users_delete,
       has_table_privilege(oid, to_regclass('public.alembic_version'), 'UPDATE') AS version_update
FROM pg_roles AS roles
WHERE rolname IN ('agrismart_app', 'agrismart_migrator', 'agrismart_test_owner')
ORDER BY rolname;

SELECT relname AS relation, pg_get_userbyid(relowner) AS owner,
       coalesce(relacl, acldefault('r', relowner)) AS relation_acl
FROM pg_class
WHERE oid IN (to_regclass('public.users'), to_regclass('public.alembic_version'));

COMMIT;
