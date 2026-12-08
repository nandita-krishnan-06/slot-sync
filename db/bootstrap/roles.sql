-- SlotSync database bootstrap: roles, schema and privileges.
--
-- Run once per database by the database administrator (the `postgres` role in
-- Supabase), then again whenever this file changes. It is idempotent.
-- Passwords are NOT set here: scripts/bootstrap_db.py sets them separately so
-- no credential is ever written into this file.
--
-- Roles are cluster-level objects, so Alembic (which manages only the `app`
-- schema's contents) cannot own them. Alembic runs as slotsync_migrator.

-- 1. Login roles with no special attributes.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'slotsync_migrator') THEN
        CREATE ROLE slotsync_migrator LOGIN;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'slotsync_app') THEN
        CREATE ROLE slotsync_app LOGIN;
    END IF;
END
$$;

ALTER ROLE slotsync_migrator
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    CONNECTION LIMIT 5;
ALTER ROLE slotsync_app
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
    CONNECTION LIMIT 20;

-- Bound how long a bug can hold locks or a connection.
ALTER ROLE slotsync_app SET statement_timeout = '15s';
ALTER ROLE slotsync_app SET lock_timeout = '5s';
ALTER ROLE slotsync_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE slotsync_migrator SET lock_timeout = '10s';
ALTER ROLE slotsync_migrator SET idle_in_transaction_session_timeout = '60s';
-- No custom search_path: SQLAlchemy and Alembic always qualify the `app`
-- schema, and a schema on the search_path breaks Alembic's drift detection.
ALTER ROLE slotsync_app RESET search_path;
ALTER ROLE slotsync_migrator RESET search_path;

-- 2. The administrator needs to act as the migrator to create its schema and
--    set its default privileges. SET without INHERIT: the admin gains nothing
--    implicitly. (PostgreSQL 16+ syntax.)
GRANT slotsync_migrator TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;

-- 3. The application schema, owned by the migrator. Nobody else gets anything
--    by default, including Supabase's browser-facing roles.
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION slotsync_migrator;
ALTER SCHEMA app OWNER TO slotsync_migrator;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
DO $$
DECLARE
    r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
        IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = r) THEN
            EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', r);
            EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM %I', r);
        END IF;
    END LOOP;
END
$$;

-- 4. The runtime role may use the schema and read and write rows. It cannot
--    create, alter, drop or truncate anything.
GRANT USAGE ON SCHEMA app TO slotsync_app;

SET ROLE slotsync_migrator;
ALTER DEFAULT PRIVILEGES IN SCHEMA app
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slotsync_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app
    GRANT USAGE, SELECT ON SEQUENCES TO slotsync_app;
-- Cover objects that already exist when this file is rerun.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO slotsync_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO slotsync_app;
RESET ROLE;

-- 5. app.users references auth.users(id) so that deleting an account deletes
--    its application data (decision D2). The migrator may reference the key
--    but cannot read or change Supabase Auth data.
GRANT USAGE ON SCHEMA auth TO slotsync_migrator;
GRANT REFERENCES (id) ON auth.users TO slotsync_migrator;
