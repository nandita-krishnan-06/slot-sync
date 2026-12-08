"""Database-level guarantees for profiles and universities (Task 022a).

These run as slotsync_app, the API's own role, so they prove what the
database enforces even if API validation were bypassed or buggy.
"""

import uuid
from collections.abc import Callable, Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg import errors

pytestmark = pytest.mark.integration

ROLES_SQL = Path(__file__).resolve().parents[4] / "db" / "bootstrap" / "roles.sql"
IIT_BOMBAY = "Indian Institute of Technology Bombay"


@pytest.fixture
def make_user(admin: psycopg.Connection, app_conn) -> Iterator[Callable[[], uuid.UUID]]:
    """Creates synthetic auth users with app.users rows; removes them afterwards."""
    created: list[uuid.UUID] = []

    def make() -> uuid.UUID:
        user_id = uuid.uuid4()
        admin.execute(
            "INSERT INTO auth.users (id, aud, role, email) "
            "VALUES (%s, 'authenticated', 'authenticated', %s)",
            (user_id, f"integration-{user_id}@example.test"),
        )
        app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (user_id,))
        created.append(user_id)
        return user_id

    yield make
    for user_id in created:
        admin.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


@pytest.fixture
def university_id(app_conn) -> uuid.UUID:
    row = app_conn.execute(
        "SELECT id FROM app.universities WHERE name = %s", (IIT_BOMBAY,)
    ).fetchone()
    assert row is not None
    return row[0]


def unique_username() -> str:
    return f"u{uuid.uuid4().hex[:12]}"


def insert_profile(conn: psycopg.Connection, user_id: uuid.UUID, **fields) -> None:
    values = {
        "user_id": user_id,
        "display_name": "Asha Rao",
        "username": unique_username(),
        "custom_university": "Example Institute of Testing",
    } | fields
    columns = ", ".join(values)
    placeholders = ", ".join(f"%({name})s" for name in values)
    conn.execute(
        f"INSERT INTO app.profiles ({columns}) VALUES ({placeholders})", values
    )


def test_seeded_universities_are_readable_and_clean(app_conn):
    rows = app_conn.execute("SELECT name, city, state FROM app.universities").fetchall()
    assert len(rows) >= 150
    names = [r[0] for r in rows]
    assert len(names) == len({n.lower() for n in names})
    for row in rows:
        for value in row:
            assert value and value == value.strip(), row


def test_profile_with_listed_university_and_optional_fields(
    app_conn, make_user, university_id
):
    user_id = make_user()
    insert_profile(
        app_conn,
        user_id,
        username="asha_rao",
        custom_university=None,
        university_id=university_id,
        degree="B.Tech",
        department="Computer Science",
        graduation_year=2027,
    )
    row = app_conn.execute(
        "SELECT username, university_id, graduation_year, created_at, updated_at "
        "FROM app.profiles WHERE user_id = %s",
        (user_id,),
    ).fetchone()
    assert row[:3] == ("asha_rao", university_id, 2027)
    assert row[3] is not None and row[4] is not None


def test_profile_with_custom_university(app_conn, make_user):
    user_id = make_user()
    insert_profile(app_conn, user_id)
    count = app_conn.execute(
        "SELECT count(*) FROM app.profiles WHERE user_id = %s", (user_id,)
    ).fetchone()
    assert count == (1,)


@pytest.mark.parametrize(
    "fields",
    [
        {"username": "ab"},  # too short
        {"username": "a" * 25},  # too long
        {"username": "Asha"},  # uppercase
        {"username": "1asha"},  # starts with a digit
        {"username": "_asha"},  # starts with underscore
        {"username": "asha-rao"},  # hyphen
        {"username": "asha.rao"},  # dot
        {"username": "āsha"},  # non-ASCII
        {"display_name": ""},
        {"display_name": " Asha"},  # untrimmed
        {"display_name": "A" * 61},
        {"display_name": "Asha\x07"},  # control character
        {"display_name": "José"},  # not NFC normalised
        {"custom_university": None},  # no university at all
        {"custom_university": "X"},  # too short
        {"custom_university": " Example "},
        {"degree": ""},
        {"degree": "D" * 81},
        {"department": ""},
        {"graduation_year": 1999},
        {"graduation_year": 2101},
    ],
)
def test_invalid_profiles_are_rejected(app_conn, make_user, fields):
    with pytest.raises(errors.CheckViolation):
        insert_profile(app_conn, make_user(), **fields)


def test_both_universities_is_rejected(app_conn, make_user, university_id):
    with pytest.raises(errors.CheckViolation):
        insert_profile(app_conn, make_user(), university_id=university_id)


def test_unknown_university_is_rejected(app_conn, make_user):
    with pytest.raises(errors.ForeignKeyViolation):
        insert_profile(
            app_conn, make_user(), custom_university=None, university_id=uuid.uuid4()
        )


def test_profile_needs_an_app_user(app_conn):
    with pytest.raises(errors.ForeignKeyViolation):
        insert_profile(app_conn, uuid.uuid4())


def test_usernames_are_unique(app_conn, make_user):
    username = unique_username()
    insert_profile(app_conn, make_user(), username=username)
    with pytest.raises(errors.UniqueViolation):
        insert_profile(app_conn, make_user(), username=username)


def test_one_profile_per_user(app_conn, make_user):
    user_id = make_user()
    insert_profile(app_conn, user_id)
    with pytest.raises(errors.UniqueViolation):
        insert_profile(app_conn, user_id)


def test_deleting_auth_account_deletes_profile_and_frees_username(
    admin, app_conn, make_user
):
    user_id = make_user()
    username = unique_username()
    insert_profile(app_conn, user_id, username=username)
    admin.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))
    remaining = app_conn.execute(
        "SELECT count(*) FROM app.profiles WHERE user_id = %s", (user_id,)
    ).fetchone()
    assert remaining == (0,)
    # The released username can now be taken by someone else.
    insert_profile(app_conn, make_user(), username=username)


@pytest.mark.parametrize(
    "statement",
    [
        "INSERT INTO app.universities (id, name) VALUES (gen_random_uuid(), 'Fake')",
        "UPDATE app.universities SET name = name || ' x'",
        "DELETE FROM app.universities",
        "TRUNCATE app.universities CASCADE",
        "ALTER TABLE app.profiles DROP CONSTRAINT ck_profiles_username_format",
    ],
)
def test_app_role_cannot_change_universities_or_constraints(app_conn, statement):
    with pytest.raises(errors.InsufficientPrivilege):
        app_conn.execute(statement)


def test_rerunning_roles_sql_keeps_universities_read_only(admin, app_conn):
    admin.execute(ROLES_SQL.read_text(encoding="utf-8"))
    with pytest.raises(errors.InsufficientPrivilege):
        app_conn.execute("DELETE FROM app.universities")
    # Ordinary tables keep their row access after the rerun.
    assert app_conn.execute("SELECT count(*) FROM app.profiles").fetchone() is not None
