"""Privacy settings, per-friend overrides and the explanation (Task 024d)."""

import pytest

pytestmark = pytest.mark.integration


def befriend(client, a, b) -> None:
    client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200


def privacy(client, person) -> dict:
    response = client.get("/api/v1/me/privacy", headers=person.headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def set_override(client, owner, viewer, level):
    return client.put(
        f"/api/v1/me/privacy/overrides/{viewer.username}",
        headers=owner.headers,
        json={"visibility": level},
    )


def entry(data, person) -> dict:
    return next(p for p in data["people"] if p["username"] == person.username)


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/me/privacy"),
        ("PATCH", "/api/v1/me/privacy"),
        ("PUT", "/api/v1/me/privacy/overrides/someone"),
        ("DELETE", "/api/v1/me/privacy/overrides/someone"),
    ],
)
def test_endpoints_need_a_token_and_a_profile(client, new_user, method, path):
    body = (
        {"default_visibility": "full"}
        if method == "PATCH"
        else {"visibility": "full"}
        if method == "PUT"
        else None
    )
    assert client.request(method, path, json=body).status_code == 401
    refused = client.request(method, path, json=body, headers=new_user())
    assert refused.status_code == 403


def test_default_is_full_and_can_change(client, make_person):
    asha = make_person()
    assert privacy(client, asha) == {
        "default_visibility": "full",
        "photo_visibility": "friends",
        "groups": [],
        "people": [],
    }
    changed = client.patch(
        "/api/v1/me/privacy",
        headers=asha.headers,
        json={"default_visibility": "availability"},
    )
    assert changed.status_code == 200
    assert privacy(client, asha)["default_visibility"] == "availability"


@pytest.mark.parametrize(
    "body",
    [{"default_visibility": "everyone"}, {}, {"default_visibility": "full", "x": 1}],
)
def test_invalid_default_is_refused(client, make_person, body):
    response = client.patch(
        "/api/v1/me/privacy", headers=make_person().headers, json=body
    )
    assert response.status_code == 422


def test_explanation_follows_default_and_override(client, make_person):
    asha, ravi = make_person(), make_person("Ravi")
    befriend(client, asha, ravi)
    assert entry(privacy(client, asha), ravi) == {
        "username": ravi.username,
        "display_name": "Ravi",
        "friend": True,
        "shared_groups": 0,
        "override": None,
        "effective": "full",
        "reason": "default",
    }
    assert set_override(client, asha, ravi, "availability").status_code == 200
    data = privacy(client, asha)
    assert entry(data, ravi)["effective"] == "availability"
    assert entry(data, ravi)["reason"] == "override"
    # The setting is the owner's own: Ravi's view of his settings is unchanged.
    assert entry(privacy(client, ravi), asha)["override"] is None

    client.patch(
        "/api/v1/me/privacy",
        headers=asha.headers,
        json={"default_visibility": "availability"},
    )
    assert set_override(client, asha, ravi, "full").status_code == 200
    assert entry(privacy(client, asha), ravi)["effective"] == "full"

    cleared = client.delete(
        f"/api/v1/me/privacy/overrides/{ravi.username}", headers=asha.headers
    )
    assert cleared.status_code == 200
    assert entry(cleared.json(), ravi)["effective"] == "availability"
    assert entry(cleared.json(), ravi)["reason"] == "default"


def test_override_only_for_current_friends(client, make_person):
    asha, ravi = make_person(), make_person()
    refused = set_override(client, asha, ravi, "full")
    assert refused.status_code == 409
    assert refused.json() == {"detail": {"code": "no_relationship"}}
    client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    assert set_override(client, asha, ravi, "full").status_code == 409  # pending
    self_override = set_override(client, asha, asha, "full")
    assert self_override.status_code == 422


def test_override_grants_nothing_after_removal_or_block(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    set_override(client, asha, ravi, "full")
    client.delete(f"/api/v1/friends/{ravi.username}", headers=asha.headers)

    # Kept (decision D7) but without effect: no relationship, no access.
    kept = entry(privacy(client, asha), ravi)
    assert kept["friend"] is False
    assert kept["override"] == "full"
    assert kept["effective"] is None
    assert kept["reason"] == "no_relationship"
    view = client.get(f"/api/v1/people/{asha.username}", headers=ravi.headers).json()
    assert view["details"] is None

    befriend(client, asha, ravi)
    client.put(f"/api/v1/blocks/{asha.username}", headers=ravi.headers)
    blocked = entry(privacy(client, asha), ravi)
    assert blocked["effective"] is None
    assert blocked["reason"] == "blocked"
    # Asha can still clear the override even though Ravi blocked her.
    cleared = client.delete(
        f"/api/v1/me/privacy/overrides/{ravi.username}", headers=asha.headers
    )
    assert cleared.status_code == 200
    assert cleared.json()["people"] == []


def test_override_for_hidden_person_is_not_found(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    client.put(f"/api/v1/blocks/{asha.username}", headers=ravi.headers)
    response = set_override(client, asha, ravi, "full")
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "person_not_found"}}


def test_clear_errors_are_uniform(client, make_person):
    asha, ravi = make_person(), make_person()
    no_override = client.delete(
        f"/api/v1/me/privacy/overrides/{ravi.username}", headers=asha.headers
    )
    missing = client.delete(
        "/api/v1/me/privacy/overrides/nobody_at_all_here", headers=asha.headers
    )
    assert no_override.status_code == missing.status_code == 404
    assert no_override.content == missing.content


def test_nobody_else_can_read_or_change_my_settings(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    # Every route acts on the caller only; there is no way to name an owner.
    set_override(client, ravi, asha, "availability")
    assert entry(privacy(client, asha), ravi)["override"] is None
    assert privacy(client, asha)["default_visibility"] == "full"
