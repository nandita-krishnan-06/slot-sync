"""People lookup and friend requests against the real database (Task 024a)."""

import threading
import uuid

import pytest

from app.relationships.service import MAX_PENDING_OUTGOING

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def send(client, sender, receiver):
    return client.post(
        "/api/v1/friend-requests",
        headers=sender.headers,
        json={"username": receiver.username},
    )


def accept(client, receiver, sender):
    return client.post(
        f"/api/v1/friend-requests/{sender.username}/accept", headers=receiver.headers
    )


def relationship(client, viewer, other) -> str:
    response = client.get(f"/api/v1/people/{other.username}", headers=viewer.headers)
    assert response.status_code == 200, response.text
    return response.json()["relationship"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/people/someone"),
        ("GET", "/api/v1/friend-requests"),
        ("POST", "/api/v1/friend-requests"),
        ("POST", "/api/v1/friend-requests/someone/accept"),
        ("POST", "/api/v1/friend-requests/someone/decline"),
        ("DELETE", "/api/v1/friend-requests/someone"),
    ],
)
def test_every_endpoint_needs_a_token_and_a_profile(client, new_user, method, path):
    body = {"username": "someone"} if method == "POST" else None
    assert client.request(method, path, json=body).status_code == 401
    refused = client.request(method, path, json=body, headers=new_user())
    assert refused.status_code == 403
    assert code(refused) == "profile_required"


def test_lookup_returns_only_the_card(client, make_person):
    asha, ravi = make_person(), make_person("Ravi Kumar")
    response = client.get(
        f"/api/v1/people/{ravi.username.upper()}", headers=asha.headers
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    # Least disclosure (decision D5): no university, no ids, no timestamps.
    assert response.json() == {
        "username": ravi.username,
        "display_name": "Ravi Kumar",
        "relationship": "none",
        "details": None,
        "photo_url": None,  # no photo uploaded
    }


def test_lookup_of_self(client, make_person):
    asha = make_person()
    assert relationship(client, asha, asha) == "self"


@pytest.mark.parametrize("name", ["nobody_by_this_name", "Not A Username!", "x"])
def test_unknown_or_malformed_usernames_get_the_same_404(client, make_person, name):
    response = client.get(f"/api/v1/people/{name}", headers=make_person().headers)
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "person_not_found"}}


def test_account_without_profile_cannot_be_found(client, make_person, new_user):
    headers = new_user()
    client.get("/api/v1/me", headers=headers)  # account exists, no profile
    response = client.post(
        "/api/v1/friend-requests",
        headers=make_person().headers,
        json={"username": "anyone_at_all"},
    )
    assert response.status_code == 404


def test_full_request_lifecycle_needs_both_people(client, make_person):
    asha, ravi = make_person(), make_person()

    sent = send(client, asha, ravi)
    assert sent.status_code == 201
    assert sent.json()["relationship"] == "outgoing_request"
    assert relationship(client, ravi, asha) == "incoming_request"

    asha_view = client.get("/api/v1/friend-requests", headers=asha.headers).json()
    ravi_view = client.get("/api/v1/friend-requests", headers=ravi.headers).json()
    assert [r["person"]["username"] for r in asha_view["outgoing"]] == [ravi.username]
    assert asha_view["incoming"] == []
    assert [r["person"]["username"] for r in ravi_view["incoming"]] == [asha.username]

    # The sender cannot accept their own request.
    assert accept(client, asha, ravi).status_code == 404

    accepted = accept(client, ravi, asha)
    assert accepted.status_code == 200
    assert accepted.json()["relationship"] == "friends"
    assert relationship(client, asha, ravi) == "friends"
    # Accepting again is harmless.
    assert accept(client, ravi, asha).json()["relationship"] == "friends"
    assert client.get("/api/v1/friend-requests", headers=ravi.headers).json() == {
        "incoming": [],
        "outgoing": [],
    }


def test_duplicate_and_crossed_requests_are_refused(client, make_person):
    asha, ravi = make_person(), make_person()
    assert send(client, asha, ravi).status_code == 201

    again = send(client, asha, ravi)
    assert again.status_code == 409
    assert code(again) == "request_exists"

    crossed = send(client, ravi, asha)  # decision D2: accept theirs instead
    assert crossed.status_code == 409
    assert code(crossed) == "incoming_request_exists"

    accept(client, ravi, asha)
    friends_already = send(client, ravi, asha)
    assert friends_already.status_code == 409
    assert code(friends_already) == "already_friends"


def test_cannot_request_self(client, make_person):
    asha = make_person()
    response = send(client, asha, asha)
    assert response.status_code == 422
    assert code(response) == "self_request"


def test_decline_lets_the_sender_ask_again(client, make_person):
    asha, ravi = make_person(), make_person()
    send(client, asha, ravi)
    # Only the receiver can decline.
    wrong = client.post(
        f"/api/v1/friend-requests/{ravi.username}/decline", headers=asha.headers
    )
    assert wrong.status_code == 404

    declined = client.post(
        f"/api/v1/friend-requests/{asha.username}/decline", headers=ravi.headers
    )
    assert declined.status_code == 204
    assert relationship(client, asha, ravi) == "none"
    assert send(client, asha, ravi).status_code == 201  # decision D3


def test_only_the_sender_can_cancel(client, make_person):
    asha, ravi = make_person(), make_person()
    send(client, asha, ravi)
    wrong = client.delete(
        f"/api/v1/friend-requests/{asha.username}", headers=ravi.headers
    )
    assert wrong.status_code == 404
    assert code(wrong) == "request_not_found"

    cancelled = client.delete(
        f"/api/v1/friend-requests/{ravi.username}", headers=asha.headers
    )
    assert cancelled.status_code == 204
    assert relationship(client, ravi, asha) == "none"
    again = client.delete(
        f"/api/v1/friend-requests/{ravi.username}", headers=asha.headers
    )
    assert again.status_code == 404


def test_a_third_person_cannot_act_on_a_request(client, make_person):
    asha, ravi, mallory = make_person(), make_person(), make_person()
    send(client, asha, ravi)
    assert accept(client, mallory, asha).status_code == 404
    assert relationship(client, ravi, asha) == "incoming_request"


def test_pending_limit(client, make_person, app_conn):
    asha = make_person()
    # Fill the limit directly in the database to keep the test fast.
    asha_id = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (asha.username,)
    ).fetchone()[0]
    others = [make_person() for _ in range(MAX_PENDING_OUTGOING)]
    for other in others:
        other_id = app_conn.execute(
            "SELECT user_id FROM app.profiles WHERE username = %s", (other.username,)
        ).fetchone()[0]
        low, high = sorted([asha_id, other_id], key=lambda u: u.bytes)
        app_conn.execute(
            "INSERT INTO app.friendships (user_low_id, user_high_id, requester_id, "
            "status) VALUES (%s, %s, %s, 'pending')",
            (low, high, asha_id),
        )
    refused = send(client, asha, make_person())
    assert refused.status_code == 409
    assert code(refused) == "pending_limit_reached"
    # Accepting incoming requests is never limited.
    ravi = make_person()
    send(client, ravi, asha)
    assert accept(client, asha, ravi).status_code == 200


def run_together(*calls):
    barrier = threading.Barrier(len(calls))
    results: list = [None] * len(calls)

    def run(i, call):
        barrier.wait()
        results[i] = call()

    threads = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate(calls)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return results


def test_simultaneous_crossed_requests_leave_one_pending_request(client, make_person):
    for _ in range(5):
        asha, ravi = make_person(), make_person()
        a, b = run_together(
            lambda a=asha, r=ravi: send(client, a, r),
            lambda a=asha, r=ravi: send(client, r, a),
        )
        assert sorted([a.status_code, b.status_code]) == [201, 409]
        loser = a if a.status_code == 409 else b
        assert code(loser) == "incoming_request_exists"


def test_simultaneous_accept_and_cancel_have_one_outcome(client, make_person):
    for _ in range(5):
        asha, ravi = make_person(), make_person()
        send(client, asha, ravi)
        accepted, cancelled = run_together(
            lambda a=asha, r=ravi: accept(client, r, a),
            lambda a=asha, r=ravi: client.delete(
                f"/api/v1/friend-requests/{r.username}", headers=a.headers
            ),
        )
        state = relationship(client, asha, ravi)
        if accepted.status_code == 200:
            assert cancelled.status_code == 404
            assert state == "friends"
        else:
            assert (accepted.status_code, cancelled.status_code) == (404, 204)
            assert state == "none"


def test_canonical_order_matches_postgres(app_conn):
    from app.relationships.models import ordered_pair

    for _ in range(200):
        a, b = uuid.uuid4(), uuid.uuid4()
        low, high = ordered_pair(a, b)
        assert app_conn.execute("SELECT %s::uuid < %s::uuid", (low, high)).fetchone()[0]
