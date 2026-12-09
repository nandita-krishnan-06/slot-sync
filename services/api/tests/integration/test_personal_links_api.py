"""Personal invitation links (Task 025d): REL-01, INV-01 and AC-33."""

import threading

import pytest

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def make_link(client, person, **body):
    response = client.post("/api/v1/me/invite", headers=person.headers, json=body)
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


def requests(client, person):
    return client.get("/api/v1/friend-requests", headers=person.headers).json()


def friends(client, person):
    return client.get("/api/v1/friends", headers=person.headers).json()


def test_personal_link_endpoints_need_a_profile(client, new_user):
    for method in ("GET", "POST", "DELETE"):
        assert client.request(method, "/api/v1/me/invite").status_code == 401
        response = client.request(method, "/api/v1/me/invite", headers=new_user())
        assert response.status_code == 403


def test_no_link_until_made_and_a_new_one_replaces_the_old(client, make_person):
    asha, ravi = make_person(), make_person()
    assert client.get("/api/v1/me/invite", headers=asha.headers).json() is None
    first = make_link(client, asha)
    assert first["expires_at"] is not None  # 30 days by default
    assert client.get("/api/v1/me/invite", headers=asha.headers).json() == first
    second = make_link(client, asha, expires_in=None)
    assert second["token"] != first["token"] and second["expires_at"] is None
    assert code(preview(client, ravi, first["token"])) == "invite_not_valid"
    assert preview(client, ravi, second["token"]).status_code == 200


def test_preview_shows_the_owners_public_card(client, make_person):
    asha, ravi = make_person("Asha Rao"), make_person()
    token = make_link(client, asha)["token"]
    body = preview(client, ravi, token).json()
    assert body["kind"] == "personal"
    assert body["person"]["username"] == asha.username
    assert body["person"]["display_name"] == "Asha Rao"
    assert body["person"]["relationship"] == "none"
    assert body["person"]["details"] is None  # not friends: card only (062)


def test_accepting_sends_a_request_that_still_needs_their_accept(
    client, make_person, app_conn
):
    asha, ravi = make_person(), make_person()
    token = make_link(client, asha)["token"]
    response = accept(client, ravi, token)
    assert response.status_code == 200
    assert response.json()["kind"] == "personal"
    assert response.json()["person"]["relationship"] == "outgoing_request"
    # A retry changes nothing and spends nothing.
    retry = accept(client, ravi, token)
    assert retry.json()["person"]["relationship"] == "outgoing_request"
    assert [r["person"]["username"] for r in requests(client, asha)["incoming"]] == [
        ravi.username
    ]
    assert friends(client, ravi) == []
    uses = app_conn.execute(
        "SELECT uses FROM app.invites WHERE token = %s", (token,)
    ).fetchone()[0]
    assert uses == 1
    # Friendship only after Asha accepts.
    client.post(f"/api/v1/friend-requests/{ravi.username}/accept", headers=asha.headers)
    again = accept(client, ravi, token)
    assert again.json()["person"]["relationship"] == "friends"


def test_when_they_already_asked_you_the_link_offers_accept(client, make_person):
    asha, ravi = make_person(), make_person()
    client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    token = make_link(client, asha)["token"]
    response = accept(client, ravi, token)
    assert response.json()["person"]["relationship"] == "incoming_request"
    assert requests(client, ravi)["outgoing"] == []


def test_own_link_is_harmless(client, make_person):
    asha = make_person()
    token = make_link(client, asha)["token"]
    assert accept(client, asha, token).json()["person"]["relationship"] == "self"
    assert requests(client, asha) == {"incoming": [], "outgoing": []}


@pytest.mark.parametrize("blocker", ["owner", "visitor"])
def test_a_block_either_way_makes_the_link_invalid(client, make_person, blocker):
    asha, ravi = make_person(), make_person()
    token = make_link(client, asha)["token"]
    if blocker == "owner":
        client.put(f"/api/v1/blocks/{ravi.username}", headers=asha.headers)
    else:
        client.put(f"/api/v1/blocks/{asha.username}", headers=ravi.headers)
    for response in (preview(client, ravi, token), accept(client, ravi, token)):
        assert response.status_code == 404
        assert response.json() == {"detail": {"code": "invite_not_valid"}}


def test_withdrawn_and_expired_links_are_invalid(client, make_person, app_conn):
    asha, ravi = make_person(), make_person()
    token = make_link(client, asha)["token"]
    assert client.delete("/api/v1/me/invite", headers=asha.headers).status_code == 204
    assert client.delete("/api/v1/me/invite", headers=asha.headers).status_code == 204
    assert code(accept(client, ravi, token)) == "invite_not_valid"
    assert client.get("/api/v1/me/invite", headers=asha.headers).json() is None

    token = make_link(client, asha, expires_in="1d")["token"]
    app_conn.execute(
        "UPDATE app.invites SET expires_at = clock_timestamp() - interval '1 second' "
        "WHERE token = %s",
        (token,),
    )
    assert code(preview(client, ravi, token)) == "invite_not_valid"
    assert client.get("/api/v1/me/invite", headers=asha.headers).json() is None


@pytest.mark.parametrize("body", [{"expires_in": "1h"}, {"max_uses": 1}])
def test_only_personal_presets(client, make_person, body):
    response = client.post(
        "/api/v1/me/invite", headers=make_person().headers, json=body
    )
    assert response.status_code == 422


def test_personal_link_never_joins_a_group(client, make_person):
    asha, ravi = make_person(), make_person()
    client.post("/api/v1/groups", headers=asha.headers, json={"name": "Lab"})
    accept(client, ravi, make_link(client, asha)["token"])
    assert client.get("/api/v1/groups", headers=ravi.headers).json() == []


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


def test_double_accept_creates_one_pending_request(client, make_person):
    asha, ravi = make_person(), make_person()
    token = make_link(client, asha)["token"]
    results = race(
        lambda: accept(client, ravi, token), lambda: accept(client, ravi, token)
    )
    assert [r.status_code for r in results] == [200, 200]
    assert len(requests(client, asha)["incoming"]) == 1
    assert friends(client, asha) == []


def test_replacing_twice_at_once_leaves_one_current_link(client, make_person, app_conn):
    asha = make_person()
    results = race(lambda: make_link(client, asha), lambda: make_link(client, asha))
    assert results[0]["token"] != results[1]["token"]
    current = app_conn.execute(
        "SELECT count(*) FROM app.invites i JOIN app.profiles p "
        "ON p.user_id = i.created_by WHERE p.username = %s AND i.kind = 'personal' "
        "AND i.revoked_at IS NULL",
        (asha.username,),
    ).fetchone()[0]
    assert current == 1
