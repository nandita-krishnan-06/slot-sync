"""Semester endpoints (Task 026b): one active semester, ended by hand."""

import threading

import pytest

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/semesters"


def code(response) -> str:
    return response.json()["detail"]["code"]


def create(client, person, year=1, term=1, **extra):
    return client.post(
        BASE, headers=person.headers, json={"year": year, "term": term, **extra}
    )


def my_timetable(client, person) -> dict:
    response = client.get("/api/v1/me/timetable", headers=person.headers)
    assert response.status_code == 200
    return response.json()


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


def test_no_semester_yet(client, make_person):
    assert my_timetable(client, make_person()) == {"semester": None, "classes": []}


def test_create_semester(client, make_person):
    asha = make_person()
    response = create(client, asha, 2, 1)
    assert response.status_code == 201
    semester = response.json()["semester"]
    assert semester["number"] == "2-1"
    assert semester["timezone"] == "Asia/Kolkata"
    assert semester["status"] == "active"
    assert semester["ended_at"] is None
    assert semester["revision"] == 0
    assert semester["ready"] is False
    assert response.json()["classes"] == []
    assert response.headers["cache-control"] == "no-store"
    assert my_timetable(client, asha)["semester"]["id"] == semester["id"]


def test_create_with_another_zone(client, make_person):
    response = create(client, make_person(), timezone="Europe/London")
    assert response.status_code == 201
    assert response.json()["semester"]["timezone"] == "Europe/London"


@pytest.mark.parametrize(
    "body",
    [
        {"year": 0, "term": 1},
        {"year": 1, "term": 4},
        {"year": 1, "term": 1, "timezone": "Asia/Mumbai"},
        {"year": 1, "term": 1, "starts_on": "2027-01-10"},
    ],
)
def test_invalid_create_bodies(client, make_person, body):
    response = client.post(BASE, headers=make_person().headers, json=body)
    assert response.status_code == 422


def test_second_active_semester_is_refused(client, make_person):
    asha = make_person()
    assert create(client, asha, 1, 1).status_code == 201
    refused = create(client, asha, 1, 2)
    assert refused.status_code == 409
    assert code(refused) == "semester_active"


def test_start_next_semester_ends_the_current_one(client, make_person):
    asha = make_person()
    first = create(client, asha, 1, 1).json()["semester"]
    second = create(client, asha, 1, 2, end_current=True)
    assert second.status_code == 201
    listed = client.get(BASE, headers=asha.headers).json()
    assert [s["number"] for s in listed] == ["1-2", "1-1"]
    old = listed[1]
    assert old["status"] == "ended"
    # No gap and no overlap: the old semester ends as the new one starts.
    assert old["ended_at"] == second.json()["semester"]["started_at"]
    assert my_timetable(client, asha)["semester"]["number"] == "1-2"
    assert old["id"] == first["id"]


def test_semester_number_cannot_repeat(client, make_person):
    asha = make_person()
    create(client, asha, 1, 1)
    refused = create(client, asha, 1, 1, end_current=True)
    assert refused.status_code == 409
    assert code(refused) == "semester_number_taken"
    # The refused request ended nothing.
    assert my_timetable(client, asha)["semester"]["number"] == "1-1"


def test_simultaneous_creates_leave_one_active_semester(client, make_person):
    for _ in range(5):
        asha = make_person()
        a, b = run_together(
            lambda p=asha: create(client, p, 1, 1),
            lambda p=asha: create(client, p, 1, 2),
        )
        assert sorted([a.status_code, b.status_code]) == [201, 409]
        assert code(a if a.status_code == 409 else b) == "semester_active"


def test_simultaneous_start_next_leaves_one_active_semester(client, make_person):
    for _ in range(5):
        asha = make_person()
        create(client, asha, 1, 1)
        a, b = run_together(
            lambda p=asha: create(client, p, 1, 2, end_current=True),
            lambda p=asha: create(client, p, 2, 1, end_current=True),
        )
        # Requests are serialised: the second ends the first's new semester.
        assert [a.status_code, b.status_code] == [201, 201]
        listed = client.get(BASE, headers=asha.headers).json()
        assert [s["status"] for s in listed].count("active") == 1


def test_end_semester(client, make_person):
    asha = make_person()
    semester = create(client, asha).json()["semester"]
    ended = client.post(f"{BASE}/{semester['id']}/end", headers=asha.headers)
    assert ended.status_code == 200
    assert ended.json()["semester"]["status"] == "ended"
    assert my_timetable(client, asha)["semester"] is None
    again = client.post(f"{BASE}/{semester['id']}/end", headers=asha.headers)
    assert again.status_code == 409
    assert code(again) == "semester_ended"
    # After ending, a new semester may start without end_current.
    assert create(client, asha, 1, 2).status_code == 201
    # The ended semester stays readable.
    read = client.get(f"{BASE}/{semester['id']}", headers=asha.headers)
    assert read.status_code == 200
    assert read.json()["semester"]["number"] == "1-1"


def test_change_timezone_invalidates_readiness(client, make_person, app_conn):
    asha = make_person()
    sid = create(client, asha).json()["semester"]["id"]
    app_conn.execute(
        "UPDATE app.semesters SET confirmed_revision = 0, confirmed_at = now() "
        "WHERE id = %s",
        (sid,),
    )
    assert my_timetable(client, asha)["semester"]["ready"] is True

    same = client.patch(
        f"{BASE}/{sid}",
        headers=asha.headers,
        json={"timezone": "Asia/Kolkata", "base_version": 0},
    )
    assert same.status_code == 200
    assert same.json()["semester"]["revision"] == 0
    assert same.json()["semester"]["ready"] is True

    moved = client.patch(
        f"{BASE}/{sid}",
        headers=asha.headers,
        json={"timezone": "Asia/Dubai", "base_version": 0},
    )
    assert moved.status_code == 200
    semester = moved.json()["semester"]
    assert semester["timezone"] == "Asia/Dubai"
    assert semester["revision"] == 1
    assert semester["version"] == 1
    assert semester["confirmed_revision"] == 0
    assert semester["ready"] is False

    stale = client.patch(
        f"{BASE}/{sid}",
        headers=asha.headers,
        json={"timezone": "UTC", "base_version": 0},
    )
    assert stale.status_code == 409
    assert code(stale) == "stale_version"


def test_ended_semesters_are_read_only(client, make_person):
    asha = make_person()
    sid = create(client, asha).json()["semester"]["id"]
    client.post(f"{BASE}/{sid}/end", headers=asha.headers)
    refused = client.patch(
        f"{BASE}/{sid}",
        headers=asha.headers,
        json={"timezone": "UTC", "base_version": 0},
    )
    assert refused.status_code == 409
    assert code(refused) == "semester_ended"


def test_delete_semester_and_classes(client, make_person, app_conn):
    asha = make_person()
    sid = create(client, asha).json()["semester"]["id"]
    app_conn.execute(
        "INSERT INTO app.timetable_classes "
        "(semester_id, weekday, start_minute, end_minute, subject) "
        "VALUES (%s, 1, 600, 660, 'Physics')",
        (sid,),
    )
    assert client.delete(f"{BASE}/{sid}", headers=asha.headers).status_code == 204
    assert client.get(f"{BASE}/{sid}", headers=asha.headers).status_code == 404
    left = app_conn.execute(
        "SELECT count(*) FROM app.timetable_classes WHERE semester_id = %s", (sid,)
    ).fetchone()[0]
    assert left == 0
    # The number is free again.
    assert create(client, asha, 1, 1).status_code == 201


def test_classes_are_listed_in_week_order(client, make_person, app_conn):
    asha = make_person()
    sid = create(client, asha).json()["semester"]["id"]
    app_conn.execute(
        "INSERT INTO app.timetable_classes "
        "(semester_id, weekday, start_minute, end_minute, subject, classroom) VALUES "
        "(%s, 3, 600, 660, 'Maths', NULL), (%s, 1, 1380, 1440, 'Lab', 'B-12'), "
        "(%s, 1, 540, 600, 'Physics', 'A-101')",
        (sid, sid, sid),
    )
    classes = my_timetable(client, asha)["classes"]
    assert [(c["weekday"], c["start"], c["end"], c["subject"]) for c in classes] == [
        (1, "09:00", "10:00", "Physics"),
        (1, "23:00", "24:00", "Lab"),
        (3, "10:00", "11:00", "Maths"),
    ]
    assert classes[0]["classroom"] == "A-101"
    assert classes[2]["classroom"] is None


def test_other_peoples_semesters_look_missing(client, make_person):
    asha, ravi = make_person(), make_person()
    sid = create(client, asha).json()["semester"]["id"]
    attempts = [
        client.get(f"{BASE}/{sid}", headers=ravi.headers),
        client.patch(
            f"{BASE}/{sid}",
            headers=ravi.headers,
            json={"timezone": "UTC", "base_version": 0},
        ),
        client.post(f"{BASE}/{sid}/end", headers=ravi.headers),
        client.delete(f"{BASE}/{sid}", headers=ravi.headers),
    ]
    for response in attempts:
        assert response.status_code == 404
        assert code(response) == "semester_not_found"
    # Nothing changed for the owner.
    semester = my_timetable(client, asha)["semester"]
    assert semester["status"] == "active"
    assert semester["timezone"] == "Asia/Kolkata"


def test_profile_is_required(client, new_user):
    headers = new_user()
    for response in (
        client.get("/api/v1/me/timetable", headers=headers),
        client.post(BASE, headers=headers, json={"year": 1, "term": 1}),
        client.get("/api/v1/timezones", headers=headers),
    ):
        assert response.status_code == 403
        assert code(response) == "profile_required"


def test_signed_out_is_refused(client):
    assert client.get("/api/v1/me/timetable").status_code == 401
    assert client.get("/api/v1/timezones").status_code == 401


def test_timezones(client, make_person):
    names = client.get("/api/v1/timezones", headers=make_person().headers).json()
    assert "Asia/Kolkata" in names
    assert names == sorted(names)
