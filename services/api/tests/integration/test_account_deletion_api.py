"""Delete my account against the real database (Task 039, AC-37).

The Auth admin call is replaced by a fake that deletes the synthetic
auth.users row, so decision 052's real trigger on auth.users removes the
application data exactly as Supabase Auth's own delete does. The real Auth
call is covered in test_me_endpoint.py.
"""

import uuid

import pytest

from app.accounts import deletion
from app.accounts.auth_admin import AuthAdminUnavailable
from tests.integration.test_photos_api import befriend, share_group

pytestmark = pytest.mark.integration

DELETE = "/api/v1/me"
PREVIEW = "/api/v1/me/deletion"


def code(response) -> str:
    return response.json()["detail"]["code"]


def user_id(app_conn, person) -> uuid.UUID:
    row = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()
    return row[0]


class FakeAuthAdmin:
    def __init__(self, admin) -> None:
        self.admin = admin
        self.deleted: list[uuid.UUID] = []
        self.fail = False

    def delete_user(self, user_id: uuid.UUID) -> None:
        if self.fail:
            raise AuthAdminUnavailable("auth delete failed with 500")
        self.deleted.append(user_id)
        self.admin.execute("DELETE FROM auth.users WHERE id = %s", (user_id,))


@pytest.fixture
def auth_admin(client, admin):
    fake = FakeAuthAdmin(admin)
    client.app.dependency_overrides[deletion._auth_admin] = lambda: fake
    yield fake
    client.app.dependency_overrides.pop(deletion._auth_admin, None)


@pytest.fixture
def person(make_person, app_conn, admin):
    """make_person, plus the auth.users row a real account has."""
    made: list[uuid.UUID] = []

    def make(display_name: str = "Asha Rao"):
        p = make_person(display_name)
        uid = user_id(app_conn, p)
        admin.execute(
            "INSERT INTO auth.users (id, aud, role, email) "
            "VALUES (%s, 'authenticated', 'authenticated', %s)",
            (uid, f"deletion-{uid}@example.test"),
        )
        made.append(uid)
        return p

    yield make
    for uid in made:
        admin.execute("DELETE FROM auth.users WHERE id = %s", (uid,))


def count(app_conn, sql: str, *args) -> int:
    return app_conn.execute(sql, args).fetchone()[0]


def test_needs_a_token_and_a_profile(client, new_user, auth_admin):
    body = {"confirm_username": "anyone"}
    assert client.request("DELETE", DELETE, json=body).status_code == 401
    assert client.get(PREVIEW).status_code == 401
    headers = new_user()
    refused = client.request("DELETE", DELETE, headers=headers, json=body)
    assert refused.status_code == 403
    assert code(refused) == "profile_required"
    assert auth_admin.deleted == []


@pytest.mark.parametrize("typed", ["", "someone_else", "asha"])
def test_wrong_username_deletes_nothing(client, person, auth_admin, app_conn, typed):
    asha = person()
    refused = client.request(
        "DELETE", DELETE, headers=asha.headers, json={"confirm_username": typed}
    )
    assert refused.status_code == 422
    assert auth_admin.deleted == []
    assert client.get("/api/v1/me", headers=asha.headers).json()["profile"]


def test_unknown_fields_are_refused(client, person, auth_admin):
    asha = person()
    refused = client.request(
        "DELETE",
        DELETE,
        headers=asha.headers,
        json={"confirm_username": asha.username, "force": True},
    )
    assert refused.status_code == 422
    assert auth_admin.deleted == []


def test_preview_lists_owned_groups_with_their_heir(client, person, auth_admin):
    asha, ravi, meera = person("Asha Rao"), person("Ravi Iyer"), person("Meera N")
    share_group(client, asha, ravi, meera)  # Ravi joined first: he inherits
    alone = client.post(
        "/api/v1/groups", headers=asha.headers, json={"name": "Just me"}
    ).json()["id"]
    share_group(client, ravi, asha)  # Asha is only a member here

    preview = client.get(PREVIEW, headers=asha.headers)

    assert preview.status_code == 200
    assert preview.headers["cache-control"] == "no-store"
    body = preview.json()
    assert body["username"] == asha.username
    assert [(g["name"], g["heir"]) for g in body["owned_groups"]] == [
        ("Just me", None),
        ("Photo circle", {"username": ravi.username, "display_name": "Ravi Iyer"}),
    ]
    assert body["owned_groups"][0]["id"] == alone


def test_deleting_removes_everything_and_hands_over_groups(
    client, person, auth_admin, app_conn
):
    asha, ravi = person("Asha Rao"), person("Ravi Iyer")
    befriend(client, asha, ravi)
    share_group(client, asha, ravi)
    sole = client.post(
        "/api/v1/groups", headers=asha.headers, json={"name": "Just me"}
    ).json()["id"]
    me = user_id(app_conn, asha)

    deleted = client.request(
        "DELETE",
        DELETE,
        headers=asha.headers,
        json={"confirm_username": f"  {asha.username.upper()} "},
    )

    assert deleted.status_code == 204, deleted.text
    assert auth_admin.deleted == [me]
    for table in ("users", "profiles", "group_members", "friendships"):
        column = "id" if table == "users" else "user_id"
        if table == "friendships":
            sql = (
                "SELECT count(*) FROM app.friendships "
                "WHERE user_low_id = %s OR user_high_id = %s"
            )
            assert count(app_conn, sql, me, me) == 0
        else:
            sql = f"SELECT count(*) FROM app.{table} WHERE {column} = %s"
            assert count(app_conn, sql, me) == 0, table
    assert count(app_conn, "SELECT count(*) FROM app.groups WHERE id = %s", sole) == 0

    # Ravi now owns the shared group and was told; Asha is no longer a friend.
    groups = client.get("/api/v1/groups", headers=ravi.headers).json()
    assert [(g["name"], g["my_role"]) for g in groups] == [("Photo circle", "owner")]
    events = client.get("/api/v1/notifications", headers=ravi.headers).json()
    assert "group_ownership_received" in {e["event_type"] for e in events["items"]}
    friends = client.get("/api/v1/friends", headers=ravi.headers).json()
    assert friends == [] or all(f["username"] != asha.username for f in friends)

    # The username is free again (owner's rule: only deletion frees it).
    assert (
        count(
            app_conn,
            "SELECT count(*) FROM app.profiles WHERE username = %s",
            asha.username,
        )
        == 0
    )


def test_a_token_from_before_the_deletion_cannot_bring_the_account_back(
    client, person, auth_admin, app_conn
):
    asha = person()
    me = user_id(app_conn, asha)
    client.request(
        "DELETE", DELETE, headers=asha.headers, json={"confirm_username": asha.username}
    )

    assert client.get("/api/v1/me", headers=asha.headers).status_code == 401
    again = client.post(
        "/api/v1/me/profile",
        headers=asha.headers,
        json={
            "display_name": "Asha",
            "username": f"u{uuid.uuid4().hex[:12]}",
            "custom_university": "Example Institute of Testing",
        },
    )
    assert again.status_code == 401
    assert count(app_conn, "SELECT count(*) FROM app.users WHERE id = %s", me) == 0
    assert (
        count(
            app_conn, "SELECT count(*) FROM app.deleted_accounts WHERE user_id = %s", me
        )
        == 1
    )


def test_auth_failure_deletes_nothing(client, person, auth_admin, app_conn):
    asha = person()
    auth_admin.fail = True

    failed = client.request(
        "DELETE", DELETE, headers=asha.headers, json={"confirm_username": asha.username}
    )

    assert failed.status_code == 503
    assert code(failed) == "deletion_unavailable"
    assert client.get("/api/v1/me", headers=asha.headers).json()["profile"]


def test_the_app_role_cannot_write_the_deleted_accounts_list(app_conn):
    import psycopg

    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        app_conn.execute(
            "INSERT INTO app.deleted_accounts (user_id) VALUES (%s)", (uuid.uuid4(),)
        )
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        app_conn.execute("DELETE FROM app.deleted_accounts")


def test_old_entries_are_pruned_on_the_next_deletion(migrator_conn, app_conn):
    old, fresh = uuid.uuid4(), uuid.uuid4()
    # On Supabase only the owner (the migrator) may write this table.
    migrator_conn.execute(
        "INSERT INTO app.deleted_accounts (user_id, deleted_at) "
        "VALUES (%s, now() - interval '2 days')",
        (old,),
    )
    app_conn.execute("INSERT INTO app.users (id) VALUES (%s)", (fresh,))
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (fresh,))
    assert (
        count(
            app_conn,
            "SELECT count(*) FROM app.deleted_accounts WHERE user_id = %s",
            old,
        )
        == 0
    )
