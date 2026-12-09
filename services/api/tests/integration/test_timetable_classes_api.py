"""Saving the week and confirming readiness (Task 026c)."""

import threading

import pytest

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/semesters"


def code(response) -> str:
    return response.json()["detail"]["code"]


def start_semester(client, person) -> dict:
    response = client.post(BASE, headers=person.headers, json={"year": 1, "term": 1})
    assert response.status_code == 201
    return response.json()["semester"]


def cls(weekday, start, end, subject="Physics", **extra) -> dict:
    return {"weekday": weekday, "start": start, "end": end, "subject": subject} | extra


def save(client, person, sid, classes, base, confirm=False):
    return client.put(
        f"{BASE}/{sid}/classes",
        headers=person.headers,
        json={"base_version": base, "confirm": confirm, "classes": classes},
    )


def confirm(client, person, sid, revision):
    return client.post(
        f"{BASE}/{sid}/confirm", headers=person.headers, json={"revision": revision}
    )


def mine(client, person) -> dict:
    return client.get("/api/v1/me/timetable", headers=person.headers).json()


@pytest.fixture
def asha(make_person):
    return make_person()


@pytest.fixture
def sid(client, asha):
    return start_semester(client, asha)["id"]


def test_confirm_an_empty_timetable(client, asha, sid):
    response = confirm(client, asha, sid, 0)
    assert response.status_code == 200
    semester = response.json()["semester"]
    assert semester["ready"] is True
    assert semester["confirmed_revision"] == 0
    assert semester["confirmed_at"] is not None
    assert response.json()["classes"] == []
    # Confirming again keeps the original confirmation time.
    again = confirm(client, asha, sid, 0).json()["semester"]
    assert again["confirmed_at"] == semester["confirmed_at"]


def test_save_then_confirm(client, asha, sid):
    saved = save(
        client,
        asha,
        sid,
        [
            cls(1, "10:00", "11:00", classroom="A-101"),
            cls(1, "11:00", "12:00", "Maths"),
        ],
        base=0,
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body["semester"]["revision"] == 1
    assert body["semester"]["version"] == 1
    assert body["semester"]["ready"] is False
    assert [(c["start"], c["subject"], c["classroom"]) for c in body["classes"]] == [
        ("10:00", "Physics", "A-101"),
        ("11:00", "Maths", None),
    ]
    confirmed = confirm(client, asha, sid, 1)
    assert confirmed.json()["semester"]["ready"] is True


def test_overlap_is_refused_and_nothing_changes(client, asha, sid):
    # AC-12: touching classes save; an overlapping pair does not.
    save(client, asha, sid, [cls(3, "10:00", "11:00")], base=0, confirm=True)
    before = mine(client, asha)
    week = [
        cls(3, "10:00", "11:00"),
        cls(3, "11:00", "12:00", "Maths"),
        cls(3, "11:30", "12:30", "Lab"),
        cls(4, "09:00", "10:00", "Chemistry"),
        cls(4, "09:00", "10:00", "Chemistry"),
    ]
    refused = save(client, asha, sid, week, base=1, confirm=True)
    assert refused.status_code == 422
    assert refused.json()["detail"] == {
        "code": "classes_overlap",
        "overlaps": [[1, 2], [3, 4]],
    }
    assert mine(client, asha) == before


def test_subject_only_edit_keeps_readiness(client, asha, sid):
    # AC-30: change only subject or classroom; readiness stays confirmed.
    first = save(client, asha, sid, [cls(2, "09:00", "10:00")], base=0, confirm=True)
    saved = first.json()
    class_id = saved["classes"][0]["id"]
    assert saved["semester"]["ready"] is True
    edited = save(
        client,
        asha,
        sid,
        [cls(2, "09:00", "10:00", "Physics II", id=class_id, classroom="B-2")],
        base=saved["semester"]["version"],
    ).json()
    assert edited["semester"]["ready"] is True
    assert edited["semester"]["revision"] == saved["semester"]["revision"]
    assert edited["semester"]["version"] == saved["semester"]["version"] + 1
    assert edited["classes"][0]["id"] == class_id
    assert edited["classes"][0]["subject"] == "Physics II"
    assert edited["classes"][0]["classroom"] == "B-2"


def test_ac29_delete_invalidates_then_save_and_confirm_the_move(client, asha, sid):
    saved = save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0, confirm=True)
    version = saved.json()["semester"]["version"]
    # Delete the class while its replacement is unfinished.
    deleted = save(client, asha, sid, [], base=version).json()["semester"]
    assert deleted["ready"] is False
    # Atomically save and confirm the class moved to 11:00 to noon.
    moved = save(
        client,
        asha,
        sid,
        [cls(1, "11:00", "12:00")],
        base=deleted["version"],
        confirm=True,
    ).json()
    assert moved["semester"]["ready"] is True
    assert moved["semester"]["revision"] == deleted["revision"] + 1
    assert [(c["start"], c["end"]) for c in moved["classes"]] == [("11:00", "12:00")]


def test_moving_a_class_invalidates_readiness_and_keeps_its_id(client, asha, sid):
    saved = save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0, confirm=True)
    item = saved.json()["classes"][0]
    moved = save(
        client,
        asha,
        sid,
        [cls(1, "11:00", "12:00", id=item["id"])],
        base=saved.json()["semester"]["version"],
    ).json()
    assert moved["semester"]["ready"] is False
    assert moved["classes"][0]["id"] == item["id"]


def test_two_classes_can_swap_times_in_one_save(client, asha, sid):
    saved = save(
        client,
        asha,
        sid,
        [cls(1, "09:00", "10:00", "Physics"), cls(1, "10:00", "11:00", "Maths")],
        base=0,
        confirm=True,
    ).json()
    physics, maths = saved["classes"]
    swapped = save(
        client,
        asha,
        sid,
        [
            cls(1, "10:00", "11:00", "Physics", id=physics["id"]),
            cls(1, "09:00", "10:00", "Maths", id=maths["id"]),
        ],
        base=saved["semester"]["version"],
    )
    assert swapped.status_code == 200
    body = swapped.json()
    assert [(c["start"], c["subject"]) for c in body["classes"]] == [
        ("09:00", "Maths"),
        ("10:00", "Physics"),
    ]
    # The busy times are unchanged, so readiness is kept.
    assert body["semester"]["ready"] is True


def test_saving_the_same_week_changes_nothing(client, asha, sid):
    saved = save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0).json()
    item = saved["classes"][0]
    again = save(
        client,
        asha,
        sid,
        [cls(1, "10:00", "11:00", id=item["id"])],
        base=saved["semester"]["version"],
    ).json()
    assert again["semester"]["version"] == saved["semester"]["version"]
    assert again["semester"]["revision"] == saved["semester"]["revision"]


def test_stale_version_is_refused(client, asha, sid):
    save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0)
    # A second tab still on version 0 tries to save a subject edit.
    stale = save(client, asha, sid, [cls(1, "10:00", "11:00", "Other")], base=0)
    assert stale.status_code == 409
    assert code(stale) == "stale_version"


def test_confirming_an_old_revision_is_refused(client, asha, sid):
    save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0)
    stale = confirm(client, asha, sid, 0)
    assert stale.status_code == 409
    assert code(stale) == "stale_revision"
    assert mine(client, asha)["semester"]["ready"] is False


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


def test_simultaneous_saves_have_one_winner(client, make_person):
    for _ in range(5):
        p = make_person()
        s = start_semester(client, p)["id"]
        results = run_together(
            lambda p=p, s=s: save(client, p, s, [cls(1, "10:00", "11:00")], base=0),
            lambda p=p, s=s: save(
                client, p, s, [cls(1, "10:30", "11:30", "Maths")], base=0
            ),
        )
        assert sorted(r.status_code for r in results) == [200, 409]
        assert len(mine(client, p)["classes"]) == 1


def test_unknown_and_duplicate_ids_are_refused(client, asha, sid, make_person):
    other = make_person()
    other_sid = start_semester(client, other)["id"]
    foreign = save(client, other, other_sid, [cls(1, "10:00", "11:00")], base=0)
    foreign_id = foreign.json()["classes"][0]["id"]
    refused = save(client, asha, sid, [cls(1, "10:00", "11:00", id=foreign_id)], base=0)
    assert refused.status_code == 422
    assert code(refused) == "unknown_class"

    saved = save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0).json()
    own_id = saved["classes"][0]["id"]
    duplicate = save(
        client,
        asha,
        sid,
        [cls(1, "10:00", "11:00", id=own_id), cls(2, "10:00", "11:00", id=own_id)],
        base=saved["semester"]["version"],
    )
    assert duplicate.status_code == 422
    assert code(duplicate) == "duplicate_class_id"
    # The other person's class is untouched.
    assert len(mine(client, other)["classes"]) == 1


def test_ended_semesters_cannot_be_edited(client, asha, sid):
    client.post(f"{BASE}/{sid}/end", headers=asha.headers)
    for response in (
        save(client, asha, sid, [cls(1, "10:00", "11:00")], base=0),
        confirm(client, asha, sid, 0),
    ):
        assert response.status_code == 409
        assert code(response) == "semester_ended"


def test_others_cannot_write_someone_elses_timetable(client, asha, sid, make_person):
    # AC-28: friends, group members and group owners get the same 404.
    ravi = make_person()
    client.post(
        "/api/v1/friend-requests",
        headers=asha.headers,
        json={"username": ravi.username},
    )
    client.post(f"/api/v1/friend-requests/{asha.username}/accept", headers=ravi.headers)
    for response in (
        save(client, ravi, sid, [cls(1, "10:00", "11:00")], base=0),
        confirm(client, ravi, sid, 0),
    ):
        assert response.status_code == 404
        assert code(response) == "semester_not_found"
    semester = mine(client, asha)["semester"]
    assert semester["version"] == 0
    assert semester["ready"] is False


def test_invalid_bodies(client, asha, sid):
    for week in (
        [cls(1, "11:00", "10:00")],
        [cls(1, "10:00", "11:00", subject="")],
        [cls(8, "10:00", "11:00")],
    ):
        assert save(client, asha, sid, week, base=0).status_code == 422
