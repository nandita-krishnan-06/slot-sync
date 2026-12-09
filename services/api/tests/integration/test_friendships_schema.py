"""Database-level guarantees for app.friendships (Task 024a), run as slotsync_app."""

import uuid

import psycopg
import pytest
from psycopg import errors

from app.relationships.models import ordered_pair

pytestmark = pytest.mark.integration


def profile_id(conn: psycopg.Connection, username: str) -> uuid.UUID:
    return conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (username,)
    ).fetchone()[0]


def insert(conn, low, high, requester, status="pending", accepted=False):
    conn.execute(
        "INSERT INTO app.friendships (user_low_id, user_high_id, requester_id, status, "
        "accepted_at) VALUES (%s, %s, %s, %s, CASE WHEN %s THEN now() END)",
        (low, high, requester, status, accepted),
    )


@pytest.fixture
def pair(make_person, app_conn) -> tuple[uuid.UUID, uuid.UUID]:
    a = profile_id(app_conn, make_person().username)
    b = profile_id(app_conn, make_person().username)
    return ordered_pair(a, b)


def test_pair_must_be_in_canonical_order(app_conn, pair):
    low, high = pair
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, high, low, low)


def test_one_row_per_pair(app_conn, pair):
    low, high = pair
    insert(app_conn, low, high, low)
    with pytest.raises(errors.UniqueViolation):
        insert(app_conn, low, high, high)


def test_requester_must_be_in_the_pair(app_conn, pair):
    low, high = pair
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, low, high, uuid.uuid4())


@pytest.mark.parametrize(
    ("status", "accepted"), [("accepted", False), ("pending", True)]
)
def test_accepted_at_matches_status(app_conn, pair, status, accepted):
    low, high = pair
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, low, high, low, status, accepted)


def test_unknown_status_is_rejected(app_conn, pair):
    low, high = pair
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, low, high, low, "blocked")


def test_people_without_profiles_cannot_appear(app_conn, pair):
    low, _ = pair
    stranger = uuid.uuid4()
    a, b = ordered_pair(low, stranger)
    with pytest.raises(errors.ForeignKeyViolation):
        insert(app_conn, a, b, low)


def test_deleting_an_account_removes_its_rows(app_conn, pair):
    low, high = pair
    insert(app_conn, low, high, low)
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (high,))
    count = app_conn.execute(
        "SELECT count(*) FROM app.friendships WHERE user_low_id = %s", (low,)
    ).fetchone()[0]
    assert count == 0


def test_blocks_are_unique_per_direction_and_not_self(app_conn, pair):
    low, high = pair
    app_conn.execute(
        "INSERT INTO app.blocks (blocker_id, blocked_id) VALUES (%s, %s)", (low, high)
    )
    with pytest.raises(errors.UniqueViolation):
        app_conn.execute(
            "INSERT INTO app.blocks (blocker_id, blocked_id) VALUES (%s, %s)",
            (low, high),
        )
    # The other direction is a separate block.
    app_conn.execute(
        "INSERT INTO app.blocks (blocker_id, blocked_id) VALUES (%s, %s)", (high, low)
    )
    with pytest.raises(errors.CheckViolation):
        app_conn.execute(
            "INSERT INTO app.blocks (blocker_id, blocked_id) VALUES (%s, %s)",
            (low, low),
        )
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (high,))
    remaining = app_conn.execute(
        "SELECT count(*) FROM app.blocks WHERE blocker_id = %s OR blocked_id = %s",
        (low, low),
    ).fetchone()[0]
    assert remaining == 0


def test_privacy_rows_are_validated(app_conn, pair):
    low, high = pair
    with pytest.raises(errors.CheckViolation):
        app_conn.execute(
            "INSERT INTO app.privacy_settings (user_id, default_visibility) "
            "VALUES (%s, 'everyone')",
            (low,),
        )
    with pytest.raises(errors.CheckViolation):
        app_conn.execute(
            "INSERT INTO app.visibility_overrides (owner_id, viewer_id, visibility) "
            "VALUES (%s, %s, 'full')",
            (low, low),
        )
    app_conn.execute(
        "INSERT INTO app.visibility_overrides (owner_id, viewer_id, visibility) "
        "VALUES (%s, %s, 'availability')",
        (low, high),
    )
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (high,))
    left = app_conn.execute(
        "SELECT count(*) FROM app.visibility_overrides WHERE owner_id = %s", (low,)
    ).fetchone()[0]
    assert left == 0
