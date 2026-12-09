"""Database rules for groups (Task 025a), checked below the API."""

import uuid

import psycopg
import pytest

pytestmark = pytest.mark.integration


def user_id(app_conn, person) -> uuid.UUID:
    row = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()
    return row[0]


def create(client, person) -> str:
    response = client.post(
        "/api/v1/groups", headers=person.headers, json={"name": "Lab partners"}
    )
    assert response.status_code == 201
    return response.json()["id"]


def owner_of(app_conn, group_id) -> uuid.UUID | None:
    row = app_conn.execute(
        "SELECT owner_id FROM app.groups WHERE id = %s", (group_id,)
    ).fetchone()
    return row[0] if row else None


def test_owner_must_be_a_member(app_conn, make_person):
    owner = user_id(app_conn, make_person())
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        app_conn.execute(
            "INSERT INTO app.groups (name, owner_id) VALUES ('Orphan', %s)", (owner,)
        )


def test_owner_membership_cannot_be_deleted(client, app_conn, make_person):
    asha = make_person()
    group_id = create(client, asha)
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        app_conn.execute(
            "DELETE FROM app.group_members WHERE group_id = %s AND user_id = %s",
            (group_id, user_id(app_conn, asha)),
        )


def test_duplicate_membership_is_impossible(client, app_conn, make_person):
    asha = make_person()
    group_id = create(client, asha)
    with pytest.raises(psycopg.errors.UniqueViolation):
        app_conn.execute(
            "INSERT INTO app.group_members (group_id, user_id) VALUES (%s, %s)",
            (group_id, user_id(app_conn, asha)),
        )


def test_deleted_owner_hands_group_to_longest_standing_member(
    client, app_conn, make_person
):
    owner, first, second = make_person(), make_person(), make_person()
    group_id = create(client, owner)
    first_id, second_id = user_id(app_conn, first), user_id(app_conn, second)
    app_conn.execute(
        "INSERT INTO app.group_members (group_id, user_id, joined_at) "
        "VALUES (%s, %s, now() - interval '2 days'), (%s, %s, now() - interval '1 day')",
        (group_id, first_id, group_id, second_id),
    )
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (user_id(app_conn, owner),))
    assert owner_of(app_conn, group_id) == first_id
    members = app_conn.execute(
        "SELECT user_id FROM app.group_members WHERE group_id = %s ORDER BY joined_at",
        (group_id,),
    ).fetchall()
    assert [m[0] for m in members] == [first_id, second_id]


def test_deleted_sole_owner_deletes_the_group(client, app_conn, make_person):
    owner = make_person()
    group_id = create(client, owner)
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (user_id(app_conn, owner),))
    assert owner_of(app_conn, group_id) is None


def test_deleted_member_just_leaves(client, app_conn, make_person):
    owner, member = make_person(), make_person()
    group_id = create(client, owner)
    member_id = user_id(app_conn, member)
    app_conn.execute(
        "INSERT INTO app.group_members (group_id, user_id) VALUES (%s, %s)",
        (group_id, member_id),
    )
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (member_id,))
    assert owner_of(app_conn, group_id) == user_id(app_conn, owner)
