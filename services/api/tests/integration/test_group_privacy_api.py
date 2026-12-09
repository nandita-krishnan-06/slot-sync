"""Effective visibility across friendships and groups (Task 025e).

Covers AC-05, AC-06 and AC-35 at the level milestone 8 can reach: the
privacy decision and /me/privacy. Schedules arrive in milestone 9, and every
schedule read will go through the same decision (decision 064).
"""

import uuid

import pytest

from app.privacy.service import decide

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def user_id(app_conn, person) -> uuid.UUID:
    return app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()[0]


def group_with(client, owner, *people, name="Study circle") -> str:
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": name}
    ).json()["id"]
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    for person in people:
        response = client.post(
            "/api/v1/invites/accept", headers=person.headers, json={"token": token}
        )
        assert response.status_code == 200
    return group_id


def befriend(client, a, b) -> None:
    client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200


def set_group(client, person, group_id, level):
    return client.put(
        f"/api/v1/me/privacy/groups/{group_id}",
        headers=person.headers,
        json={"visibility": level},
    )


def privacy(client, person):
    return client.get("/api/v1/me/privacy", headers=person.headers).json()


def seen_by(client, owner, viewer) -> dict | None:
    for person in privacy(client, owner)["people"]:
        if person["username"] == viewer.username:
            return person
    return None


@pytest.fixture
def decision(app_conn, client):
    """What `viewer` may see of `owner`, straight from the policy."""
    session_factory = client.app.state.session_factory

    def check(owner, viewer):
        with session_factory() as db:
            return decide(db, user_id(app_conn, owner), user_id(app_conn, viewer))

    return check


def test_sharing_a_group_grants_access_without_friendship(
    client, make_person, decision
):
    asha, ravi, outsider = make_person("Asha"), make_person("Ravi"), make_person()
    group_with(client, asha, ravi)
    result = decision(asha, ravi)
    assert (result.level, result.reason) == ("full", "group")
    assert decision(asha, outsider).allowed is False
    entry = seen_by(client, asha, ravi)
    assert entry["friend"] is False and entry["shared_groups"] == 1
    assert (entry["effective"], entry["reason"]) == ("full", "group")
    # Group access does not reveal friend-only profile details (decision 062).
    card = client.get(f"/api/v1/people/{asha.username}", headers=ravi.headers).json()
    assert card["details"] is None


def test_most_restrictive_shared_group_wins(client, make_person, decision):
    """AC-06: availability-only group plus an unconfigured group (default full)."""
    asha, ravi = make_person(), make_person()
    restricted = group_with(client, asha, ravi, name="Lab")
    group_with(client, asha, ravi, name="Club")
    assert set_group(client, asha, restricted, "availability").status_code == 200
    result = decision(asha, ravi)
    assert (result.level, result.reason) == ("availability", "group")
    # An explicit per-person override wins while a relationship exists.
    client.put(
        f"/api/v1/me/privacy/overrides/{ravi.username}",
        headers=asha.headers,
        json={"visibility": "full"},
    )
    result = decision(asha, ravi)
    assert (result.level, result.reason) == ("full", "override")


def test_unconfigured_groups_follow_the_default(client, make_person, decision):
    asha, ravi = make_person(), make_person()
    group_id = group_with(client, asha, ravi)
    client.patch(
        "/api/v1/me/privacy",
        headers=asha.headers,
        json={"default_visibility": "availability"},
    )
    assert decision(asha, ravi).level == "availability"
    set_group(client, asha, group_id, "full")
    assert decision(asha, ravi).level == "full"
    cleared = client.delete(
        f"/api/v1/me/privacy/groups/{group_id}", headers=asha.headers
    )
    assert cleared.status_code == 200
    assert cleared.json()["groups"] == [
        {"id": group_id, "name": "Study circle", "visibility": None}
    ]
    assert decision(asha, ravi).level == "availability"


def test_friend_with_no_shared_group_gets_the_default(client, make_person, decision):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    result = decision(asha, ravi)
    assert (result.level, result.reason) == ("full", "default")


def test_ending_friendship_keeps_group_access(client, make_person, decision):
    """AC-35: a shared group keeps access after the friendship ends."""
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    group_id = group_with(client, asha, ravi)
    set_group(client, asha, group_id, "availability")
    client.delete(f"/api/v1/friends/{ravi.username}", headers=asha.headers)
    result = decision(asha, ravi)
    assert (result.level, result.reason) == ("availability", "group")


def test_block_overrides_group_access_both_ways(client, make_person, decision):
    """AC-05 and AC-35: a block denies both directions despite a shared group."""
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    group_with(client, asha, ravi)
    client.put(f"/api/v1/blocks/{ravi.username}", headers=asha.headers)
    for owner, viewer in ((asha, ravi), (ravi, asha)):
        result = decision(owner, viewer)
        assert (result.level, result.reason) == (None, "blocked")


def test_leaving_ends_group_access_and_clears_the_setting(
    client, make_person, decision, app_conn
):
    """REL-04: leaving or removal ends access that came from the group."""
    asha, ravi, mira = make_person(), make_person(), make_person()
    group_id = group_with(client, asha, ravi, mira)
    set_group(client, ravi, group_id, "availability")
    client.put(
        f"/api/v1/me/privacy/overrides/{asha.username}",
        headers=ravi.headers,
        json={"visibility": "full"},
    )
    client.post(f"/api/v1/groups/{group_id}/leave", headers=ravi.headers)
    assert decision(ravi, asha).allowed is False
    assert decision(asha, ravi).allowed is False
    # The override survives with no effect, and grants nothing alone (016).
    entry = seen_by(client, ravi, asha)
    assert entry["override"] == "full" and entry["effective"] is None
    rows = app_conn.execute(
        "SELECT count(*) FROM app.group_visibility WHERE group_id = %s", (group_id,)
    ).fetchone()
    assert rows == (0,)

    client.delete(
        f"/api/v1/groups/{group_id}/members/{mira.username}", headers=asha.headers
    )
    assert decision(asha, mira).allowed is False


def test_overrides_need_a_friendship_or_a_shared_group(client, make_person):
    asha, ravi, stranger = make_person(), make_person(), make_person()
    group_with(client, asha, ravi)
    ok = client.put(
        f"/api/v1/me/privacy/overrides/{ravi.username}",
        headers=asha.headers,
        json={"visibility": "availability"},
    )
    assert ok.status_code == 200
    refused = client.put(
        f"/api/v1/me/privacy/overrides/{stranger.username}",
        headers=asha.headers,
        json={"visibility": "availability"},
    )
    assert refused.status_code == 409 and code(refused) == "no_relationship"


def test_group_settings_are_for_members_only(client, make_person):
    asha, outsider = make_person(), make_person()
    group_id = group_with(client, asha)
    for response in (
        set_group(client, outsider, group_id, "availability"),
        client.delete(
            f"/api/v1/me/privacy/groups/{group_id}", headers=outsider.headers
        ),
        set_group(client, outsider, str(uuid.uuid4()), "availability"),
    ):
        assert response.status_code == 404 and code(response) == "group_not_found"
    assert set_group(client, asha, group_id, "nothing").status_code == 422


def test_owner_gets_no_extra_visibility(client, make_person, decision):
    """AC-03: ownership confers no additional schedule access (decision 041)."""
    owner, member = make_person(), make_person()
    group_id = group_with(client, owner, member)
    set_group(client, member, group_id, "availability")
    assert decision(member, owner).level == "availability"
