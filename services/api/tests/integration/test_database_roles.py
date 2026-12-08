"""Least-privilege checks for the SlotSync database roles (Task 021c)."""

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from psycopg import errors

pytestmark = pytest.mark.integration

SUPABASE_CLIENT_ROLES = ("anon", "authenticated", "service_role")


@pytest.fixture
def auth_user_id(admin: psycopg.Connection) -> Iterator[uuid.UUID]:
    """A synthetic Supabase Auth user, removed afterwards."""
    user_id = uuid.uuid4()
    admin.execute(
        "INSERT INTO auth.users (id, aud, role, email) "
        "VALUES (%s, 'authenticated', 'authenticated', %s)",
        (user_id, f"integration-{user_id}@example.test"),
    )
    yield user_id
    admin.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


def test_app_role_reads_and_writes_rows(app_conn, auth_user_id):
    app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (auth_user_id,))
    row = app_conn.execute(
        "SELECT id, created_at FROM app.users WHERE id = %s", (auth_user_id,)
    ).fetchone()
    assert row is not None and row[0] == auth_user_id and row[1] is not None
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (auth_user_id,))


def test_app_users_requires_an_existing_auth_account(app_conn):
    with pytest.raises(errors.ForeignKeyViolation):
        app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (uuid.uuid4(),))


def test_deleting_auth_account_deletes_app_user(admin, app_conn, auth_user_id):
    app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (auth_user_id,))
    admin.execute("DELETE FROM auth.users WHERE id = %s", (auth_user_id,))
    remaining = app_conn.execute(
        "SELECT count(*) FROM app.users WHERE id = %s", (auth_user_id,)
    ).fetchone()
    assert remaining == (0,)


@pytest.mark.parametrize(
    "statement",
    [
        "CREATE TABLE app.not_allowed (id int)",
        "CREATE TABLE public.not_allowed (id int)",
        "ALTER TABLE app.users ADD COLUMN not_allowed int",
        "DROP TABLE app.users",
        "TRUNCATE app.users",
        "SELECT id FROM auth.users LIMIT 1",
        "CREATE SCHEMA not_allowed",
    ],
)
def test_app_role_cannot_change_schema_or_read_auth(app_conn, statement):
    with pytest.raises(errors.InsufficientPrivilege):
        app_conn.execute(statement)


def test_migrator_cannot_read_auth_data(migrator_conn):
    with pytest.raises(errors.InsufficientPrivilege):
        migrator_conn.execute("SELECT email FROM auth.users LIMIT 1")


def test_roles_have_no_elevated_attributes(admin):
    rows = admin.execute(
        "SELECT rolname, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls, rolreplication "
        "FROM pg_roles WHERE rolname IN ('slotsync_app', 'slotsync_migrator') ORDER BY 1"
    ).fetchall()
    assert [r[0] for r in rows] == ["slotsync_app", "slotsync_migrator"]
    for row in rows:
        assert row[1:] == (False, False, False, False, False), row[0]


def test_app_role_does_not_own_anything(admin):
    owned = admin.execute(
        "SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner "
        "WHERE r.rolname = 'slotsync_app'"
    ).fetchone()
    assert owned == (0,)


def test_supabase_client_roles_have_no_access_to_app_schema(admin):
    existing = [
        r[0]
        for r in admin.execute(
            "SELECT rolname FROM pg_roles WHERE rolname = ANY(%s)",
            (list(SUPABASE_CLIENT_ROLES),),
        )
    ]
    for role in existing:
        usage, create = admin.execute(
            "SELECT has_schema_privilege(%s, 'app', 'USAGE'), "
            "has_schema_privilege(%s, 'app', 'CREATE')",
            (role, role),
        ).fetchone()
        assert (usage, create) == (False, False), role
        # Look tables up by catalog OID: the admin itself has no USAGE on `app`.
        accessible = admin.execute(
            "SELECT c.relname FROM pg_class c "
            "JOIN pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'app' AND has_table_privilege(%s, c.oid, "
            "'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')",
            (role,),
        ).fetchall()
        assert accessible == [], role
