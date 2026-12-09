"""Ownership transfer and member removal (Task 025c): AC-34 and REL-04."""

import threading

import pytest

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def join(client, owner, person, group_id) -> None:
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    response = client.post(
        "/api/v1/invites/accept", headers=person.headers, json={"token": token}
    )
    assert response.status_code == 200


@pytest.fixture
def group(client, make_person):
    """An owner, two members and an outsider, and the group's id."""
    owner = make_person("Owner Olu")
    member = make_person("Member Mira")
    other = make_person("Other Omar")
    outsider = make_person("Outsider Otto")
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": "Study circle"}
    ).json()["id"]
    join(client, owner, member, group_id)
    join(client, owner, other, group_id)
    return owner, member, other, outsider, group_id


def transfer(client, actor, group_id, username):
    return client.post(
        f"/api/v1/groups/{group_id}/transfer",
        headers=actor.headers,
        json={"username": username},
    )


def remove(client, actor, group_id, username):
    return client.delete(
        f"/api/v1/groups/{group_id}/members/{username}", headers=actor.headers
    )


def read(client, actor, group_id):
    return client.get(f"/api/v1/groups/{group_id}", headers=actor.headers)


def roles(client, actor, group_id) -> dict[str, str]:
    return {
        m["username"]: m["role"]
        for m in read(client, actor, group_id).json()["members"]
    }


def test_transfer_then_former_owner_is_ordinary_and_can_leave(client, group):
    owner, member, other, _, group_id = group
    # The owner cannot leave while still owner (AC-34).
    assert (
        code(client.post(f"/api/v1/groups/{group_id}/leave", headers=owner.headers))
        == "owner_must_transfer"
    )

    moved = transfer(client, owner, group_id, member.username.upper())
    assert moved.status_code == 200
    assert moved.json()["my_role"] == "member"
    assert roles(client, member, group_id)[member.username] == "owner"
    assert roles(client, member, group_id)[owner.username] == "member"

    # The former owner is now denied privileged actions...
    for response in (
        client.patch(
            f"/api/v1/groups/{group_id}", headers=owner.headers, json={"name": "X"}
        ),
        transfer(client, owner, group_id, other.username),
        remove(client, owner, group_id, other.username),
        client.post(
            f"/api/v1/groups/{group_id}/invites", headers=owner.headers, json={}
        ),
        client.delete(f"/api/v1/groups/{group_id}", headers=owner.headers),
    ):
        assert response.status_code == 403 and code(response) == "owner_only"
    # ...while the new owner has them.
    assert (
        client.patch(
            f"/api/v1/groups/{group_id}", headers=member.headers, json={"name": "Y"}
        ).status_code
        == 200
    )
    # And the former owner can now leave.
    left = client.post(f"/api/v1/groups/{group_id}/leave", headers=owner.headers)
    assert left.status_code == 204
    assert read(client, owner, group_id).status_code == 404


def test_transfer_needs_a_current_member(client, group):
    owner, _, _, outsider, group_id = group
    for username in (outsider.username, "nobody_here", "../x"):
        response = transfer(client, owner, group_id, username)
        assert response.status_code == 404 and code(response) == "member_not_found"
    assert code(transfer(client, owner, group_id, owner.username)) == "self_transfer"


def test_members_and_outsiders_cannot_transfer_or_remove(client, group):
    owner, member, other, outsider, group_id = group
    assert code(transfer(client, member, group_id, other.username)) == "owner_only"
    assert code(remove(client, member, group_id, other.username)) == "owner_only"
    assert (
        code(transfer(client, outsider, group_id, member.username)) == "group_not_found"
    )
    assert (
        code(remove(client, outsider, group_id, member.username)) == "group_not_found"
    )
    assert roles(client, owner, group_id)[owner.username] == "owner"


def test_owner_removes_a_member_who_loses_access_at_once(client, group, make_person):
    owner, member, other, _, group_id = group
    client.post(
        "/api/v1/friend-requests",
        headers=member.headers,
        json={"username": other.username},
    )
    client.post(
        f"/api/v1/friend-requests/{member.username}/accept", headers=other.headers
    )

    assert remove(client, owner, group_id, member.username).status_code == 204
    assert read(client, member, group_id).status_code == 404
    assert client.get("/api/v1/groups", headers=member.headers).json() == []
    assert member.username not in roles(client, owner, group_id)
    # Independent friendships survive (REL-04).
    friends = client.get("/api/v1/friends", headers=member.headers).json()
    assert [f["username"] for f in friends] == [other.username]
    # Removing again, or removing yourself, is refused.
    assert code(remove(client, owner, group_id, member.username)) == "member_not_found"
    assert code(remove(client, owner, group_id, owner.username)) == "self_remove"


def test_removed_member_can_rejoin_with_a_valid_link(client, group):
    owner, member, _, _, group_id = group
    remove(client, owner, group_id, member.username)
    join(client, owner, member, group_id)
    assert member.username in roles(client, owner, group_id)


def test_owner_can_remove_and_transfer_to_people_they_blocked(client, group):
    owner, member, other, _, group_id = group
    client.put(f"/api/v1/blocks/{member.username}", headers=owner.headers)
    client.put(f"/api/v1/blocks/{owner.username}", headers=other.headers)
    assert transfer(client, owner, group_id, other.username).status_code == 200
    assert remove(client, other, group_id, member.username).status_code == 204


def test_sole_member_owner_deletes_the_group(client, make_person):
    owner = make_person()
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": "Solo"}
    ).json()["id"]
    assert (
        code(client.post(f"/api/v1/groups/{group_id}/leave", headers=owner.headers))
        == "owner_must_transfer"
    )
    assert (
        client.delete(f"/api/v1/groups/{group_id}", headers=owner.headers).status_code
        == 204
    )


def race(*calls):
    barrier = threading.Barrier(len(calls))
    results: list = [None] * len(calls)

    def run(index, call):
        barrier.wait()
        results[index] = call()

    threads = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate(calls)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


@pytest.mark.parametrize("attempt", range(3))
def test_transfer_racing_the_heir_leaving_keeps_an_owner(
    client, group, app_conn, attempt
):
    owner, member, _, _, group_id = group
    moved, left = race(
        lambda: transfer(client, owner, group_id, member.username),
        lambda: client.post(f"/api/v1/groups/{group_id}/leave", headers=member.headers),
    )
    # Serialised by the group lock: either the member left first (transfer
    # finds no such member) or became owner first (and so cannot leave).
    assert (moved.status_code, left.status_code) in {(404, 204), (200, 409)}
    row = app_conn.execute(
        "SELECT g.owner_id, m.user_id FROM app.groups g "
        "LEFT JOIN app.group_members m ON m.group_id = g.id AND m.user_id = g.owner_id "
        "WHERE g.id = %s",
        (group_id,),
    ).fetchone()
    assert row[1] is not None  # the owner is still a member


@pytest.mark.parametrize("attempt", range(3))
def test_two_transfers_at_once_leave_exactly_one_owner(client, group, attempt):
    owner, member, other, _, group_id = group
    results = race(
        lambda: transfer(client, owner, group_id, member.username),
        lambda: transfer(client, owner, group_id, other.username),
    )
    # The second one runs after the first and finds the caller no longer owner.
    assert sorted(r.status_code for r in results) == [200, 403]
    owners = [u for u, r in roles(client, member, group_id).items() if r == "owner"]
    assert len(owners) == 1 and owners[0] in (member.username, other.username)
