"""Blocking (Task 024c, decision D6): both directions deny relationship access."""

import threading

import pytest

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def send(client, a, b):
    return client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )


def befriend(client, a, b) -> None:
    assert send(client, a, b).status_code == 201
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200


def block(client, a, b):
    return client.put(f"/api/v1/blocks/{b.username}", headers=a.headers)


def unblock(client, a, b):
    return client.delete(f"/api/v1/blocks/{b.username}", headers=a.headers)


def lookup(client, viewer, other):
    return client.get(f"/api/v1/people/{other.username}", headers=viewer.headers)


def friends(client, viewer) -> list[str]:
    return [
        f["username"]
        for f in client.get("/api/v1/friends", headers=viewer.headers).json()
    ]


def requests(client, viewer) -> dict:
    return client.get("/api/v1/friend-requests", headers=viewer.headers).json()


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/blocks"),
        ("PUT", "/api/v1/blocks/someone"),
        ("DELETE", "/api/v1/blocks/someone"),
    ],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    assert client.request(method, path).status_code == 401
    assert client.request(method, path, headers=new_user()).status_code == 403


def test_block_ends_friendship_for_both(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    assert block(client, asha, ravi).status_code == 204
    assert friends(client, asha) == friends(client, ravi) == []


@pytest.mark.parametrize("blocker_sent", [True, False])
def test_block_removes_pending_requests_either_way(client, make_person, blocker_sent):
    asha, ravi = make_person(), make_person()
    if blocker_sent:
        send(client, asha, ravi)
    else:
        send(client, ravi, asha)
    block(client, asha, ravi)
    empty = {"incoming": [], "outgoing": []}
    assert requests(client, asha) == requests(client, ravi) == empty


def test_blocked_person_cannot_find_the_blocker(client, make_person):
    asha, ravi = make_person(), make_person()
    block(client, asha, ravi)
    hidden = lookup(client, ravi, asha)
    missing = client.get("/api/v1/people/nobody_at_all_here", headers=ravi.headers)
    # Byte for byte the same as a username that does not exist.
    assert hidden.status_code == missing.status_code == 404
    assert hidden.content == missing.content
    assert hidden.headers["content-type"] == missing.headers["content-type"]


def test_blocked_person_cannot_request_or_block_back_visibly(client, make_person):
    asha, ravi = make_person(), make_person()
    block(client, asha, ravi)
    request = send(client, ravi, asha)
    assert request.status_code == 404
    assert code(request) == "person_not_found"
    assert block(client, ravi, asha).status_code == 404


def test_blocker_sees_blocked_state_and_cannot_request(client, make_person):
    asha, ravi = make_person(), make_person()
    block(client, asha, ravi)
    view = lookup(client, asha, ravi).json()
    assert view["relationship"] == "blocked"
    assert view["details"] is None
    refused = send(client, asha, ravi)
    assert refused.status_code == 409
    assert code(refused) == "you_blocked"


def test_blocking_is_idempotent_and_listed(client, make_person):
    asha, ravi, zoya = make_person(), make_person("Ravi"), make_person("Zoya")
    assert block(client, asha, ravi).status_code == 204
    assert block(client, asha, zoya).status_code == 204
    assert block(client, asha, ravi).status_code == 204
    listed = client.get("/api/v1/blocks", headers=asha.headers).json()
    assert [b["username"] for b in listed] == [zoya.username, ravi.username]
    assert set(listed[0]) == {"username", "display_name", "blocked_at"}
    # The blocked list is private to the blocker.
    assert client.get("/api/v1/blocks", headers=ravi.headers).json() == []


def test_unblock_restores_nothing(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    block(client, asha, ravi)
    assert unblock(client, asha, ravi).status_code == 204
    assert friends(client, asha) == []
    assert lookup(client, ravi, asha).json()["relationship"] == "none"
    assert lookup(client, asha, ravi).json()["relationship"] == "none"
    # They may become friends again only through a new request.
    befriend(client, ravi, asha)
    assert friends(client, asha) == [ravi.username]


def test_both_blocked_each_other_and_unblock_one_side(client, make_person):
    asha, ravi = make_person(), make_person()
    # Both block at the same moment, before either sees the other's block.
    barrier = threading.Barrier(2)
    results = {}

    def run(name, a, b):
        barrier.wait()
        results[name] = block(client, a, b).status_code

    threads = [
        threading.Thread(target=run, args=("asha", asha, ravi)),
        threading.Thread(target=run, args=("ravi", ravi, asha)),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert 204 in results.values()
    if results == {"asha": 204, "ravi": 204}:
        # Asha lifts hers; Ravi's block still hides him from her and denies
        # everything, and she can still unblock even though he blocked her.
        assert unblock(client, asha, ravi).status_code == 204
        assert lookup(client, asha, ravi).status_code == 404
        assert send(client, asha, ravi).status_code == 404


def test_unblock_errors_reveal_nothing(client, make_person):
    asha, ravi, stranger = make_person(), make_person(), make_person()
    block(client, ravi, asha)  # Ravi blocked Asha; Asha never blocked anyone
    hidden = unblock(client, asha, ravi)
    missing = client.delete("/api/v1/blocks/nobody_at_all_here", headers=asha.headers)
    not_blocked = unblock(client, asha, stranger)
    assert hidden.status_code == missing.status_code == not_blocked.status_code == 404
    assert hidden.content == missing.content == not_blocked.content


def test_cannot_block_self(client, make_person):
    asha = make_person()
    response = block(client, asha, asha)
    assert response.status_code == 422
    assert code(response) == "self_block"


def test_block_and_request_race_leaves_no_request(client, make_person):
    for _ in range(5):
        asha, ravi = make_person(), make_person()
        barrier = threading.Barrier(2)

        def do_block(a=asha, r=ravi, barrier=barrier):
            barrier.wait()
            block(client, a, r)

        def do_send(a=asha, r=ravi, barrier=barrier):
            barrier.wait()
            send(client, r, a)

        threads = [threading.Thread(target=do_block), threading.Thread(target=do_send)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        empty = {"incoming": [], "outgoing": []}
        assert requests(client, asha) == requests(client, ravi) == empty


def test_block_and_accept_race_leaves_no_friendship(client, make_person):
    for _ in range(5):
        asha, ravi = make_person(), make_person()
        send(client, ravi, asha)
        barrier = threading.Barrier(2)

        def do_block(a=asha, r=ravi, barrier=barrier):
            barrier.wait()
            block(client, a, r)

        def do_accept(a=asha, r=ravi, barrier=barrier):
            barrier.wait()
            client.post(
                f"/api/v1/friend-requests/{r.username}/accept", headers=a.headers
            )

        threads = [
            threading.Thread(target=do_block),
            threading.Thread(target=do_accept),
        ]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert friends(client, asha) == friends(client, ravi) == []
