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

-- New roles default to NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION
-- and NOBYPASSRLS. Supabase's `postgres` role is not a superuser, so it may not
-- restate those attributes here; tests/integration asserts they stay off.
ALTER ROLE slotsync_migrator CONNECTION LIMIT 5;
ALTER ROLE slotsync_app CONNECTION LIMIT 20;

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

-- 3. The application schema, owned by the migrator. Everything that changes
--    the schema's privileges runs as its owner.
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION slotsync_migrator;

-- btree_gist lets an exclusion constraint combine plain equality (same
-- semester) with range overlap (same weekday and time), so the database
-- itself refuses overlapping timetable classes. Extensions need the
-- administrator; Supabase keeps them in the `extensions` schema. Index
-- operator classes are found without a search_path, so the migrator needs no
-- privilege on that schema.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

SET ROLE slotsync_migrator;

-- Nobody gets anything by default, including Supabase's browser-facing roles.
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
ALTER DEFAULT PRIVILEGES IN SCHEMA app
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slotsync_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app
    GRANT USAGE, SELECT ON SEQUENCES TO slotsync_app;
-- Cover objects that already exist when this file is rerun.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO slotsync_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO slotsync_app;
-- Reference tables that only Alembic data migrations may change stay
-- read-only for the runtime role, even when this file reruns the grant above.
-- Keep this list in step with the migrations that create such tables.
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['app.universities', 'app.deleted_accounts'] LOOP
        IF to_regclass(t) IS NOT NULL THEN
            EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %s FROM slotsync_app', t);
        END IF;
    END LOOP;
END
$$;

RESET ROLE;

-- 5. Deleting a Supabase Auth account deletes its application data
--    (decision D2). A foreign key to auth.users is not possible: Supabase's
--    postgres role holds no GRANT OPTION on the auth schema, so a table owned
--    by slotsync_migrator cannot reference it. Instead an AFTER DELETE trigger
--    on auth.users calls a SECURITY DEFINER function owned by the migrator,
--    which deletes the matching app.users row (and, later, everything that
--    cascades from it inside the app schema).
SET ROLE slotsync_migrator;
CREATE OR REPLACE FUNCTION app.delete_user_data_on_auth_delete()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
AS $$
BEGIN
    -- app.users exists only after `alembic upgrade head`.
    IF to_regclass('app.users') IS NOT NULL THEN
        DELETE FROM app.users WHERE id = OLD.id;
    END IF;
    RETURN OLD;
END
$$;
REVOKE ALL ON FUNCTION app.delete_user_data_on_auth_delete() FROM PUBLIC;
RESET ROLE;

-- The administrator may look the function up and attach it, nothing more.
SET ROLE slotsync_migrator;
DO $$
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA app TO %I', session_user);
    EXECUTE format(
        'GRANT EXECUTE ON FUNCTION app.delete_user_data_on_auth_delete() TO %I',
        session_user
    );
END
$$;
RESET ROLE;

-- OR REPLACE needs only the TRIGGER privilege; DROP TRIGGER needs ownership.
CREATE OR REPLACE TRIGGER slotsync_delete_user_data
    AFTER DELETE ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION app.delete_user_data_on_auth_delete();
