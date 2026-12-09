"""Another person's timetable through the privacy rule (Task 026e).

Covers PRIV-02, PRIV-03 and AC-06: full shows subject and classroom,
availability-only omits them from the JSON itself, and access needs a
friendship or a shared group with no block either way.
"""

import json

import pytest

pytestmark = pytest.mark.integration


def code(response) -> str:
    return response.json()["detail"]["code"]


def befriend(client, a, b) -> None:
    client.post(
        "/api/v1/friend-requests", headers=a.headers, json={"username": b.username}
    )
    accepted = client.post(
        f"/api/v1/friend-requests/{a.username}/accept", headers=b.headers
    )
    assert accepted.status_code == 200


def group_with(client, owner, *people, name="Study circle") -> str:
    group_id = client.post(
        "/api/v1/groups", headers=owner.headers, json={"name": name}
    ).json()["id"]
    token = client.get(
        f"/api/v1/groups/{group_id}/invites", headers=owner.headers
    ).json()[0]["token"]
    for person in people:
        joined = client.post(
            "/api/v1/invites/accept", headers=person.headers, json={"token": token}
        )
        assert joined.status_code == 200
    return group_id


def with_timetable(client, person, confirm=True) -> None:
    sid = client.post(
        "/api/v1/me/semesters", headers=person.headers, json={"year": 2, "term": 1}
    ).json()["semester"]["id"]
    saved = client.put(
        f"/api/v1/me/semesters/{sid}/classes",
        headers=person.headers,
        json={
            "base_version": 0,
            "confirm": confirm,
            "classes": [
                {
                    "weekday": 1,
                    "start": "10:00",
                    "end": "11:00",
                    "subject": "Organic chemistry",
                    "classroom": "Lab 4",
                },
                {"weekday": 3, "start": "14:00", "end": "15:30", "subject": "Maths"},
            ],
        },
    )
    assert saved.status_code == 200


def view(client, viewer, owner):
    return client.get(
        f"/api/v1/people/{owner.username}/timetable", headers=viewer.headers
    )


def set_default(client, person, level):
    client.patch(
        "/api/v1/me/privacy",
        headers=person.headers,
        json={"default_visibility": level},
    )


def set_override(client, owner, viewer, level):
    response = client.put(
        f"/api/v1/me/privacy/overrides/{viewer.username}",
        headers=owner.headers,
        json={"visibility": level},
    )
    assert response.status_code == 200


def set_group(client, person, group_id, level):
    response = client.put(
        f"/api/v1/me/privacy/groups/{group_id}",
        headers=person.headers,
        json={"visibility": level},
    )
    assert response.status_code == 200


FULL_CLASSES = [
    {
        "weekday": 1,
        "start": "10:00",
        "end": "11:00",
        "subject": "Organic chemistry",
        "classroom": "Lab 4",
    },
    {
        "weekday": 3,
        "start": "14:00",
        "end": "15:30",
        "subject": "Maths",
        "classroom": None,
    },
]
BUSY_ONLY = [
    {"weekday": 1, "start": "10:00", "end": "11:00"},
    {"weekday": 3, "start": "14:00", "end": "15:30"},
]


def assert_availability_only(response) -> None:
    assert response.status_code == 200
    body = response.json()
    assert body["visibility"] == "availability"
    assert body["classes"] == BUSY_ONLY
    assert body["semester"] == {"timezone": "Asia/Kolkata", "ready": True}
    # Not just empty: the keys and values are absent from the JSON itself.
    raw = json.dumps(body)
    for leaked in ("subject", "classroom", "number", "Organic", "Lab 4", "2-1"):
        assert leaked not in raw


def assert_full(response) -> None:
    assert response.status_code == 200
    body = response.json()
    assert body["visibility"] == "full"
    assert body["classes"] == FULL_CLASSES
    assert body["semester"] == {
        "number": "2-1",
        "timezone": "Asia/Kolkata",
        "ready": True,
    }
    assert "id" not in json.dumps(body["classes"])


def test_friend_sees_the_full_default(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    assert_full(view(client, ravi, asha))


def test_owner_sees_their_own(client, make_person):
    asha = make_person()
    with_timetable(client, asha)
    assert_full(view(client, asha, asha))


def test_availability_only_default(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    set_default(client, asha, "availability")
    assert_availability_only(view(client, ravi, asha))


def test_override_wins_both_ways(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    set_override(client, asha, ravi, "availability")
    assert_availability_only(view(client, ravi, asha))
    set_default(client, asha, "availability")
    set_override(client, asha, ravi, "full")
    assert_full(view(client, ravi, asha))


def test_ac06_most_restrictive_shared_group(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    restricted = group_with(client, asha, ravi, name="Lab")
    group_with(client, asha, ravi, name="Club")  # unconfigured: default full
    set_group(client, asha, restricted, "availability")
    assert_availability_only(view(client, ravi, asha))
    # An explicit per-person full override grants details while authorized.
    set_override(client, asha, ravi, "full")
    assert_full(view(client, ravi, asha))


def test_group_only_member_sees_the_timetable(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    group_with(client, asha, ravi)
    assert_full(view(client, ravi, asha))


def test_no_relationship_sees_nothing(client, make_person):
    asha, stranger = make_person(), make_person()
    with_timetable(client, asha)
    response = view(client, stranger, asha)
    assert response.status_code == 403
    assert code(response) == "no_relationship"
    assert "Organic" not in response.text


def test_override_alone_grants_nothing(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    set_override(client, asha, ravi, "full")
    client.delete(f"/api/v1/friends/{ravi.username}", headers=asha.headers)
    response = view(client, ravi, asha)
    assert response.status_code == 403
    assert code(response) == "no_relationship"


@pytest.mark.parametrize("blocker", ["owner", "viewer"])
def test_blocks_hide_the_timetable_both_ways(client, make_person, blocker):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    group_with(client, asha, ravi)  # a shared group does not bypass a block
    a, b = (asha, ravi) if blocker == "owner" else (ravi, asha)
    assert (
        client.put(f"/api/v1/blocks/{b.username}", headers=a.headers).status_code == 204
    )
    response = view(client, ravi, asha)
    assert response.status_code == 404
    assert code(response) == "person_not_found"


def test_unknown_username(client, make_person):
    response = view(client, make_person(), type("P", (), {"username": "nobody_x"}))
    assert response.status_code == 404
    assert code(response) == "person_not_found"


def test_no_semester_and_unconfirmed(client, make_person):
    asha, ravi = make_person(), make_person()
    befriend(client, asha, ravi)
    assert view(client, ravi, asha).json() == {
        "visibility": "full",
        "semester": None,
        "classes": [],
    }
    with_timetable(client, asha, confirm=False)
    assert view(client, ravi, asha).json()["semester"]["ready"] is False


def test_ended_semesters_are_not_shared(client, make_person):
    asha, ravi = make_person(), make_person()
    with_timetable(client, asha)
    befriend(client, asha, ravi)
    sid = client.get("/api/v1/me/timetable", headers=asha.headers).json()["semester"][
        "id"
    ]
    client.post(f"/api/v1/me/semesters/{sid}/end", headers=asha.headers)
    body = view(client, ravi, asha).json()
    assert body["semester"] is None
    assert body["classes"] == []
