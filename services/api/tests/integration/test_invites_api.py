"""Group invitation links (Task 025b): INV-01, AC-04 and AC-33."""

import threading
import uuid

import pytest

from app.groups import service as groups_service
from app.invites import service

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def create_group(client, owner, name="Study circle") -> str:
    response = client.post("/api/v1/groups", headers=owner.headers, json={"name": name})
    assert response.status_code == 201
    return response.json()["id"]


def links(client, person, group_id):
    return client.get(f"/api/v1/groups/{group_id}/invites", headers=person.headers)


def new_link(client, owner, group_id, **body):
    response = client.post(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers, json=body
    )
    assert response.status_code == 201, response.text
    return response.json()


def accept(client, person, token):
    return client.post(
        "/api/v1/invites/accept", headers=person.headers, json={"token": token}
    )


def preview(client, person, token):
    return client.post(
        "/api/v1/invites/preview", headers=person.headers, json={"token": token}
    )


def roster(client, person, group_id) -> list[str]:
    response = client.get(f"/api/v1/groups/{group_id}", headers=person.headers)
    assert response.status_code == 200
    return [m["username"] for m in response.json()["members"]]


def uses(app_conn, token) -> int:
    return app_conn.execute(
        "SELECT uses FROM app.invites WHERE token = %s", (token,)
    ).fetchone()[0]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", f"/api/v1/groups/{uuid.uuid4()}/invites"),
        ("POST", f"/api/v1/groups/{uuid.uuid4()}/invites"),
        ("DELETE", f"/api/v1/groups/{uuid.uuid4()}/invites/{uuid.uuid4()}"),
        ("POST", "/api/v1/invites/preview"),
        ("POST", "/api/v1/invites/accept"),
    ],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    body = {"token": "x" * 22}
    assert client.request(method, path, json=body).status_code == 401
    response = client.request(method, path, headers=new_user(), json=body)
    assert response.status_code == 403
    assert code(response) == "profile_required"


def test_new_group_has_one_default_link(client, make_person):
    owner = make_person()
    group_id = create_group(client, owner)
    [link] = links(client, owner, group_id).json()
    assert len(link["token"]) == 22
    assert link["max_uses"] is None and link["uses"] == 0
    assert link["expires_at"] is not None


def test_signed_in_preview_shows_only_permitted_fields(client, make_person):
    owner, guest = make_person("Owner Olu"), make_person()
    group_id = create_group(client, owner, "Physics lab")
    token = links(client, owner, group_id).json()[0]["token"]
    response = preview(client, guest, token)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "kind",
        "group_name",
        "invited_by",
        "expires_at",
        "already_member",
    }
    assert body["group_name"] == "Physics lab"
    assert body["invited_by"] == {
        "username": owner.username,
        "display_name": "Owner Olu",
    }
    assert body["already_member"] is False
    assert owner.username in str(body) and "members" not in body


def test_join_creates_membership_and_counts_one_use(client, make_person, app_conn):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    joined = accept(client, guest, token)
    assert joined.status_code == 200
    assert joined.json() == {
        "kind": "group",
        "group_id": group_id,
        "already_member": False,
    }
    assert guest.username in roster(client, owner, group_id)
    assert uses(app_conn, token) == 1


def test_retry_and_existing_members_spend_nothing(client, make_person, app_conn):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = new_link(client, owner, group_id, max_uses=1)["token"]
    assert accept(client, guest, token).json()["already_member"] is False
    # The link is now used up, yet the retry still succeeds and changes nothing.
    retry = accept(client, guest, token)
    assert retry.status_code == 200 and retry.json()["already_member"] is True
    assert accept(client, owner, token).json()["already_member"] is True
    assert uses(app_conn, token) == 1
    assert roster(client, owner, group_id).count(guest.username) == 1
    assert preview(client, guest, token).json()["already_member"] is True


def test_used_up_link_admits_nobody_else(client, make_person):
    owner, first, second = make_person(), make_person(), make_person()
    group_id = create_group(client, owner)
    token = new_link(client, owner, group_id, max_uses=1)["token"]
    assert accept(client, first, token).status_code == 200
    refused = accept(client, second, token)
    assert refused.status_code == 404 and code(refused) == "invite_not_valid"
    assert preview(client, second, token).status_code == 404
    assert second.username not in roster(client, owner, group_id)


def test_revoked_link_admits_nobody(client, make_person):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    link = new_link(client, owner, group_id)
    revoked = client.delete(
        f"/api/v1/groups/{group_id}/invites/{link['id']}", headers=owner.headers
    )
    assert revoked.status_code == 204
    again = client.delete(
        f"/api/v1/groups/{group_id}/invites/{link['id']}", headers=owner.headers
    )
    assert again.status_code == 204
    assert link["id"] not in [i["id"] for i in links(client, owner, group_id).json()]
    assert code(accept(client, guest, link["token"])) == "invite_not_valid"


def test_expired_link_admits_nobody(client, make_person, app_conn):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = new_link(client, owner, group_id, expires_in="1h")["token"]
    app_conn.execute(
        "UPDATE app.invites SET expires_at = clock_timestamp() - interval '1 second' "
        "WHERE token = %s",
        (token,),
    )
    assert code(accept(client, guest, token)) == "invite_not_valid"
    assert code(preview(client, guest, token)) == "invite_not_valid"


@pytest.mark.parametrize("token", ["x" * 22, "short", "../../etc", "x" * 64])
def test_unknown_and_malformed_tokens_look_the_same(client, make_person, token):
    guest = make_person()
    for response in (accept(client, guest, token), preview(client, guest, token)):
        assert response.status_code == 404
        assert response.json() == {"detail": {"code": "invite_not_valid"}}


def test_deleted_group_link_is_not_valid(client, make_person):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    client.delete(f"/api/v1/groups/{group_id}", headers=owner.headers)
    assert code(accept(client, guest, token)) == "invite_not_valid"


def test_only_the_owner_creates_and_revokes_but_members_can_share(client, make_person):
    owner, member, outsider = make_person(), make_person(), make_person()
    group_id = create_group(client, owner)
    link = links(client, owner, group_id).json()[0]
    accept(client, member, link["token"])

    assert [i["id"] for i in links(client, member, group_id).json()] == [link["id"]]
    created = client.post(
        f"/api/v1/groups/{group_id}/invites", headers=member.headers, json={}
    )
    revoked = client.delete(
        f"/api/v1/groups/{group_id}/invites/{link['id']}", headers=member.headers
    )
    assert created.status_code == revoked.status_code == 403
    assert code(created) == code(revoked) == "owner_only"

    for response in (
        links(client, outsider, group_id),
        client.post(
            f"/api/v1/groups/{group_id}/invites", headers=outsider.headers, json={}
        ),
    ):
        assert response.status_code == 404 and code(response) == "group_not_found"


def test_revoking_another_groups_link_is_not_found(client, make_person):
    owner = make_person()
    mine, other = create_group(client, owner, "A"), create_group(client, owner, "B")
    other_link = links(client, owner, other).json()[0]
    response = client.delete(
        f"/api/v1/groups/{mine}/invites/{other_link['id']}", headers=owner.headers
    )
    assert response.status_code == 404 and code(response) == "invite_not_found"


@pytest.mark.parametrize(
    "body",
    [{"expires_in": "2d"}, {"max_uses": 7}, {"max_uses": 0}, {"extra": True}],
)
def test_only_presets_are_accepted(client, make_person, body):
    owner = make_person()
    group_id = create_group(client, owner)
    response = client.post(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers, json=body
    )
    assert response.status_code == 422


def test_active_link_limit(client, make_person, monkeypatch):
    monkeypatch.setattr(service, "MAX_ACTIVE_LINKS", 2)
    owner = make_person()
    group_id = create_group(client, owner)  # one link already
    new_link(client, owner, group_id)
    refused = client.post(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers, json={}
    )
    assert refused.status_code == 409 and code(refused) == "invite_limit_reached"


def test_full_group_admits_nobody(client, make_person, monkeypatch):
    monkeypatch.setattr(groups_service, "MAX_MEMBERS", 2)
    owner, first, second = make_person(), make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    assert accept(client, first, token).status_code == 200
    full = accept(client, second, token)
    assert full.status_code == 409 and code(full) == "group_full"


def test_blocker_is_hidden_from_preview_but_joining_still_works(client, make_person):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    client.put(f"/api/v1/blocks/{guest.username}", headers=owner.headers)
    shown = preview(client, guest, token).json()
    assert shown["invited_by"] is None
    assert accept(client, guest, token).status_code == 200


def test_leaving_and_rejoining_spends_a_use(client, make_person, app_conn):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    accept(client, guest, token)
    client.post(f"/api/v1/groups/{group_id}/leave", headers=guest.headers)
    assert accept(client, guest, token).json()["already_member"] is False
    assert uses(app_conn, token) == 2


# Races (AC-33). Each thread uses its own database connection through the
# API, and a barrier releases them together.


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


def test_two_people_racing_for_the_last_use(client, make_person, app_conn):
    owner, first, second = make_person(), make_person(), make_person()
    group_id = create_group(client, owner)
    token = new_link(client, owner, group_id, max_uses=1)["token"]
    results = race(
        lambda: accept(client, first, token), lambda: accept(client, second, token)
    )
    assert sorted(r.status_code for r in results) == [200, 404]
    assert uses(app_conn, token) == 1
    assert len(roster(client, owner, group_id)) == 2


def test_one_person_double_accepting_joins_once(client, make_person, app_conn):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    token = links(client, owner, group_id).json()[0]["token"]
    results = race(
        lambda: accept(client, guest, token), lambda: accept(client, guest, token)
    )
    assert [r.status_code for r in results] == [200, 200]
    assert sorted(r.json()["already_member"] for r in results) == [False, True]
    assert uses(app_conn, token) == 1


@pytest.mark.parametrize("attempt", range(5))
def test_accept_racing_revoke_never_admits_after_revocation(
    client, make_person, app_conn, attempt
):
    owner, guest = make_person(), make_person()
    group_id = create_group(client, owner)
    link = new_link(client, owner, group_id)
    joined, revoked = race(
        lambda: accept(client, guest, link["token"]),
        lambda: client.delete(
            f"/api/v1/groups/{group_id}/invites/{link['id']}", headers=owner.headers
        ),
    )
    assert revoked.status_code == 204
    member = guest.username in roster(client, owner, group_id)
    assert member == (joined.status_code == 200)
    # Whoever won, the database agrees: a join is counted, and if the
    # revocation came first nobody joined.
    row = app_conn.execute(
        "SELECT uses, revoked_at FROM app.invites WHERE id = %s", (link["id"],)
    ).fetchone()
    assert row[0] == (1 if member else 0) and row[1] is not None


def test_many_people_racing_for_a_ten_use_link(client, make_person, app_conn):
    owner = make_person()
    guests = [make_person() for _ in range(12)]
    group_id = create_group(client, owner)
    token = new_link(client, owner, group_id, max_uses=10)["token"]
    results = race(*[lambda g=g: accept(client, g, token) for g in guests])
    assert sorted(r.status_code for r in results) == [200] * 10 + [404] * 2
    assert uses(app_conn, token) == 10
    assert len(roster(client, owner, group_id)) == 11
