"""Batched privacy decisions for search (Task 030a).

`decide_many` must give exactly the answer `decide` gives for each owner,
in a fixed number of queries however many owners are asked about.
"""

import uuid

import pytest
from sqlalchemy import event

from app.privacy.service import decide, decide_many

pytestmark = pytest.mark.integration


def user_id(app_conn, person) -> uuid.UUID:
    return app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()[0]


def befriend(client, a, b) -> None:
    client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200, accepted.text


def group_with(client, owner, *people) -> str:
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": "Study circle"}
    ).json()["id"]
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    for person in people:
        joined = client.post(
            "/api/v1/invites/accept", headers=person.headers, json={"token": token}
        )
        assert joined.status_code == 200, joined.text
    return group_id


def ok(response) -> None:
    assert response.status_code in (200, 204), response.text


@pytest.fixture
def world(client, make_person, app_conn):
    """A viewer and one owner for every branch of the policy."""
    viewer = make_person("Viewer")
    people = {
        name: make_person(name)
        for name in (
            "friend",
            "friend_availability_default",
            "friend_with_override",
            "group_only",
            "group_availability",
            "group_unconfigured_default_availability",
            "friend_and_restrictive_group",
            "blocked_by_viewer",
            "blocked_viewer",
            "unrelated",
        )
    }
    befriend(client, viewer, people["friend"])

    befriend(client, viewer, people["friend_availability_default"])
    ok(
        client.patch(
            "/api/v1/me/privacy",
            headers=people["friend_availability_default"].headers,
            json={"default_visibility": "availability"},
        )
    )

    owner = people["friend_with_override"]
    befriend(client, viewer, owner)
    ok(
        client.patch(
            "/api/v1/me/privacy",
            headers=owner.headers,
            json={"default_visibility": "availability"},
        )
    )
    ok(
        client.put(
            f"/api/v1/me/privacy/overrides/{viewer.username}",
            headers=owner.headers,
            json={"visibility": "full"},
        )
    )

    group_with(client, viewer, people["group_only"])

    owner = people["group_availability"]
    group_id = group_with(client, viewer, owner)
    ok(
        client.put(
            f"/api/v1/me/privacy/groups/{group_id}",
            headers=owner.headers,
            json={"visibility": "availability"},
        )
    )

    owner = people["group_unconfigured_default_availability"]
    group_with(client, viewer, owner)
    ok(
        client.patch(
            "/api/v1/me/privacy",
            headers=owner.headers,
            json={"default_visibility": "availability"},
        )
    )

    # Two shared groups, one restricted: the most restrictive wins.
    owner = people["friend_and_restrictive_group"]
    befriend(client, viewer, owner)
    group_with(client, viewer, owner)
    restricted = group_with(client, owner, viewer)
    ok(
        client.put(
            f"/api/v1/me/privacy/groups/{restricted}",
            headers=owner.headers,
            json={"visibility": "availability"},
        )
    )

    # Blocks deny access even with a shared group, in both directions.
    owner = people["blocked_by_viewer"]
    group_with(client, viewer, owner)
    ok(client.put(f"/api/v1/blocks/{owner.username}", headers=viewer.headers))
    owner = people["blocked_viewer"]
    befriend(client, viewer, owner)
    group_with(client, owner, viewer)
    ok(client.put(f"/api/v1/blocks/{viewer.username}", headers=owner.headers))

    ids = {name: user_id(app_conn, person) for name, person in people.items()}
    return user_id(app_conn, viewer), ids


EXPECTED = {
    "friend": ("full", "default"),
    "friend_availability_default": ("availability", "default"),
    "friend_with_override": ("full", "override"),
    "group_only": ("full", "group"),
    "group_availability": ("availability", "group"),
    "group_unconfigured_default_availability": ("availability", "group"),
    "friend_and_restrictive_group": ("availability", "group"),
    "blocked_by_viewer": (None, "blocked"),
    "blocked_viewer": (None, "blocked"),
    "unrelated": (None, "no_relationship"),
}


def test_agrees_with_decide_for_every_branch(client, world):
    viewer, ids = world
    stranger = uuid.uuid4()  # no profile at all
    owners = [*ids.values(), viewer, stranger]
    with client.app.state.session_factory() as db:
        batched = decide_many(db, owners, viewer)
        one_by_one = {owner: decide(db, owner, viewer) for owner in owners}
    assert batched == one_by_one
    for name, (level, reason) in EXPECTED.items():
        assert (batched[ids[name]].level, batched[ids[name]].reason) == (
            level,
            reason,
        ), name
    assert (batched[viewer].level, batched[viewer].reason) == ("full", "self")
    assert batched[stranger].reason == "no_relationship"


def test_duplicates_and_empty_input(client, world):
    viewer, ids = world
    friend = ids["friend"]
    with client.app.state.session_factory() as db:
        assert decide_many(db, [], viewer) == {}
        assert decide_many(db, [viewer], viewer)[viewer].reason == "self"
        assert list(decide_many(db, [friend, friend], viewer)) == [friend]


def count_queries(db, call) -> int:
    statements: list[str] = []

    def record(conn, cursor, statement, *args):
        statements.append(statement)

    engine = db.get_bind()
    event.listen(engine, "before_cursor_execute", record)
    try:
        call()
    finally:
        event.remove(engine, "before_cursor_execute", record)
    return len(statements)


def test_query_count_does_not_grow_with_people(client, world):
    viewer, ids = world
    owners = list(ids.values())
    with client.app.state.session_factory() as db:
        decide_many(db, owners[:1], viewer)  # warm the connection
        one = count_queries(db, lambda: decide_many(db, owners[:1], viewer))
        many = count_queries(db, lambda: decide_many(db, owners, viewer))
    assert one == many == 5
