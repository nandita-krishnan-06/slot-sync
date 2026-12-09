"""Friends list, friend-only profile details and removal (Task 024b)."""

import pytest

pytestmark = pytest.mark.integration


def befriend(client, a, b) -> None:
    sent = client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    assert sent.status_code == 201, sent.text
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200, accepted.text


def person(client, viewer, other) -> dict:
    response = client.get(f"/api/v1/people/{other.username}", headers=viewer.headers)
    assert response.status_code == 200, response.text
    return response.json()


def friends(client, viewer) -> list[str]:
    response = client.get("/api/v1/friends", headers=viewer.headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return [f["username"] for f in response.json()]


@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", "/api/v1/friends"), ("DELETE", "/api/v1/friends/someone")],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    assert client.request(method, path).status_code == 401
    refused = client.request(method, path, headers=new_user())
    assert refused.status_code == 403


def test_friends_list_is_sorted_and_mutual(client, make_person):
    asha = make_person("Asha Rao")
    zoya, bina = make_person("zoya Ali"), make_person("Bina Shah")
    befriend(client, asha, zoya)
    befriend(client, bina, asha)
    listed = client.get("/api/v1/friends", headers=asha.headers).json()
    assert [f["display_name"] for f in listed] == ["Bina Shah", "zoya Ali"]
    assert set(listed[0]) == {"username", "display_name", "friends_since"}
    assert friends(client, zoya) == [asha.username]


def test_pending_requests_are_not_friends(client, make_person):
    asha, ravi = make_person(), make_person()
    client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    assert friends(client, asha) == []
    assert friends(client, ravi) == []
    assert person(client, ravi, asha)["details"] is None


def test_only_friends_and_self_see_details(client, make_person):
    asha, ravi, stranger = make_person(), make_person(), make_person()
    befriend(client, asha, ravi)
    expected = {
        "university": "Example Institute of Testing",
        "degree": None,
        "department": None,
        "graduation_year": None,
    }
    assert person(client, asha, ravi)["details"] == expected
    assert person(client, ravi, ravi)["details"] == expected
    assert person(client, stranger, ravi)["details"] is None


def test_either_friend_can_remove_without_approval(client, make_person):
    for remover_is_requester in (True, False):
        asha, ravi = make_person(), make_person()
        befriend(client, asha, ravi)
        remover, other = (asha, ravi) if remover_is_requester else (ravi, asha)
        removed = client.delete(
            f"/api/v1/friends/{other.username}", headers=remover.headers
        )
        assert removed.status_code == 204
        assert friends(client, asha) == friends(client, ravi) == []
        # Access derived from the friendship ends for both (AC-35).
        for viewer, target in ((other, remover), (remover, other)):
            view = person(client, viewer, target)
            assert view["relationship"] == "none"
            assert view["details"] is None


def test_removing_is_not_repeatable_and_needs_a_friendship(client, make_person):
    asha, ravi, mallory = make_person(), make_person(), make_person()
    befriend(client, asha, ravi)
    # A third person cannot end someone else's friendship.
    third = client.delete(f"/api/v1/friends/{ravi.username}", headers=mallory.headers)
    assert third.status_code == 404
    assert third.json() == {"detail": {"code": "friendship_not_found"}}
    assert friends(client, asha) == [ravi.username]

    client.delete(f"/api/v1/friends/{ravi.username}", headers=asha.headers)
    again = client.delete(f"/api/v1/friends/{ravi.username}", headers=asha.headers)
    assert again.status_code == 404


def test_remove_does_not_cancel_a_pending_request(client, make_person):
    asha, ravi = make_person(), make_person()
    client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    response = client.delete(f"/api/v1/friends/{asha.username}", headers=ravi.headers)
    assert response.status_code == 404
    assert person(client, ravi, asha)["relationship"] == "incoming_request"


def test_friends_can_become_friends_again(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    client.delete(f"/api/v1/friends/{asha.username}", headers=ravi.headers)
    befriend(client, ravi, asha)
    assert friends(client, asha) == [ravi.username]


def test_remove_unknown_person(client, make_person):
    response = client.delete(
        "/api/v1/friends/nobody_here_at_all", headers=make_person().headers
    )
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "person_not_found"}}
