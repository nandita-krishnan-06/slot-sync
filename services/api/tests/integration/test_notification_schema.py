"""Constraints on app.notifications and app.notification_preferences (Task 032b)."""

import uuid

import psycopg
import pytest
from psycopg import errors

pytestmark = pytest.mark.integration


@pytest.fixture
def people(admin: psycopg.Connection, app_conn: psycopg.Connection):
    """Three profiles through auth.users, removed afterwards."""
    ids = [uuid.uuid4() for _ in range(3)]
    for index, user_id in enumerate(ids):
        admin.execute(
            "INSERT INTO auth.users (id, aud, role, email) "
            "VALUES (%s, 'authenticated', 'authenticated', %s)",
            (user_id, f"n{index}-{user_id}@example.test"),
        )
        app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (user_id,))
        app_conn.execute(
            "INSERT INTO app.profiles (user_id, display_name, username, "
            "custom_university) VALUES (%s, %s, %s, 'Test University')",
            (user_id, f"Person {index}", f"n{index}_{user_id.hex[:10]}"),
        )
    yield ids
    for user_id in ids:
        admin.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


def insert(db, recipient, event, actor=None, group_id=None, name=None):
    return db.execute(
        "INSERT INTO app.notifications "
        "(recipient_id, event_type, actor_id, group_id, group_name) "
        "VALUES (%s, %s, %s, %s, %s) RETURNING id",
        (recipient, event, actor, group_id, name),
    ).fetchone()[0]


def test_each_event_shape_is_accepted(app_conn, people):
    me, them, _ = people
    insert(app_conn, me, "friend_request_received", actor=them)
    insert(app_conn, me, "friend_request_accepted", actor=them)
    insert(app_conn, me, "group_member_removed", name="Chem")
    insert(app_conn, me, "group_ownership_received")
    insert(app_conn, me, "group_deleted", name="Chem")


@pytest.mark.parametrize(
    "event, kwargs",
    [
        ("friend_became_free", {}),
        ("group_member_removed", {}),  # snapshot name missing
        ("group_deleted", {}),
        ("group_member_removed", {"name": "Chem", "actor": True}),  # names the remover
        ("friend_request_received", {"name": "Chem", "actor": True}),
        ("group_ownership_received", {"name": "Chem"}),
        ("group_member_removed", {"name": "  padded "}),
        ("group_deleted", {"name": ""}),
    ],
)
def test_wrong_shapes_are_rejected(app_conn, people, event, kwargs):
    me, them, _ = people
    actor = them if kwargs.get("actor") else None
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, me, event, actor=actor, name=kwargs.get("name"))


def test_never_to_oneself(app_conn, people):
    me = people[0]
    with pytest.raises(errors.CheckViolation):
        insert(app_conn, me, "friend_request_received", actor=me)


def test_one_unread_request_per_sender_but_read_ones_do_not_count(app_conn, people):
    me, them, other = people
    first = insert(app_conn, me, "friend_request_received", actor=them)
    with pytest.raises(errors.UniqueViolation):
        insert(app_conn, me, "friend_request_received", actor=them)
    insert(app_conn, me, "friend_request_received", actor=other)  # another sender
    app_conn.execute(
        "UPDATE app.notifications SET read_at = now() WHERE id = %s", (first,)
    )
    insert(app_conn, me, "friend_request_received", actor=them)  # after reading


def test_deleting_the_actor_keeps_the_row_without_a_reference(admin, app_conn, people):
    me, them, _ = people
    note = insert(app_conn, me, "friend_request_accepted", actor=them)
    admin.execute("DELETE FROM auth.users WHERE id = %s", (them,))
    actor = app_conn.execute(
        "SELECT actor_id FROM app.notifications WHERE id = %s", (note,)
    ).fetchone()
    assert actor == (None,)


def test_deleting_the_recipient_deletes_their_notifications(admin, app_conn, people):
    me, them, _ = people
    insert(app_conn, me, "friend_request_received", actor=them)
    admin.execute("DELETE FROM auth.users WHERE id = %s", (me,))
    count = app_conn.execute(
        "SELECT count(*) FROM app.notifications WHERE recipient_id = %s", (me,)
    ).fetchone()
    assert count == (0,)


def test_preferences_are_one_row_per_person_and_type(app_conn, people):
    me = people[0]
    app_conn.execute(
        "INSERT INTO app.notification_preferences (user_id, event_type, enabled) "
        "VALUES (%s, 'group_deleted', false)",
        (me,),
    )
    with pytest.raises(errors.UniqueViolation):
        app_conn.execute(
            "INSERT INTO app.notification_preferences (user_id, event_type, enabled) "
            "VALUES (%s, 'group_deleted', true)",
            (me,),
        )
    with pytest.raises(errors.CheckViolation):
        app_conn.execute(
            "INSERT INTO app.notification_preferences (user_id, event_type, enabled) "
            "VALUES (%s, 'friend_became_free', true)",
            (me,),
        )


def test_the_app_role_can_use_the_tables(app_conn, people):
    me, them, _ = people
    note = app_conn.execute(
        "INSERT INTO app.notifications (recipient_id, event_type, actor_id) "
        "VALUES (%s, 'friend_request_received', %s) RETURNING id",
        (me, them),
    ).fetchone()[0]
    app_conn.execute("DELETE FROM app.notifications WHERE id = %s", (note,))
