"""Exam periods, exam timetables and exam readiness (Task 029c; TT-06)."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/semesters"


def code(response) -> str:
    return response.json()["detail"]["code"]


def day(offset: int) -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date() + timedelta(days=offset)


def start_semester(client, person) -> dict:
    response = client.post(BASE, headers=person.headers, json={"year": 1, "term": 1})
    assert response.status_code == 201
    return response.json()["semester"]


def add_period(client, person, sid, first, last, **times):
    body = {"start_date": str(first), "end_date": str(last)} | times
    return client.post(f"{BASE}/{sid}/exam-periods", headers=person.headers, json=body)


def exam(on, start, end, subject="Physics", **extra) -> dict:
    return {"date": str(on), "start": start, "end": end, "subject": subject} | extra


def save_exams(client, person, sid, pid, exams, base, confirm=False):
    return client.put(
        f"{BASE}/{sid}/exam-periods/{pid}/exams",
        headers=person.headers,
        json={"base_version": base, "confirm": confirm, "exams": exams},
    )


def confirm(client, person, sid, pid, revision):
    return client.post(
        f"{BASE}/{sid}/exam-periods/{pid}/confirm",
        headers=person.headers,
        json={"revision": revision},
    )


def semester_of(client, person, sid) -> dict:
    return client.get(f"{BASE}/{sid}", headers=person.headers).json()["semester"]


@pytest.fixture
def asha(make_person):
    return make_person()


@pytest.fixture
def ravi(make_person):
    return make_person("Ravi Iyer")


@pytest.fixture
def sid(client, asha):
    return start_semester(client, asha)["id"]


@pytest.fixture
def period(client, asha, sid):
    """Asha's end-semester exams, days 10 to 20, whole days."""
    response = add_period(client, asha, sid, day(10), day(20))
    assert response.status_code == 201, response.text
    return response.json()["period"]


# --- Periods -------------------------------------------------------------


def test_new_period_covers_whole_days_and_starts_unconfirmed(client, asha, sid, period):
    assert period["start_date"] == str(day(10)) and period["start"] == "00:00"
    assert period["end_date"] == str(day(20)) and period["end"] == "24:00"
    assert (period["revision"], period["version"], period["ready"]) == (0, 0, False)
    listed = client.get(f"{BASE}/{sid}/exam-periods", headers=asha.headers).json()
    assert listed == [{"period": period, "exams": []}]


def test_period_may_start_at_a_time_of_day(client, asha, sid):
    """AC-09's shape: exams start at 11:00 on their first day."""
    response = add_period(client, asha, sid, day(3), day(4), start="11:00", end="13:00")
    assert response.status_code == 201
    assert (response.json()["period"]["start"], response.json()["period"]["end"]) == (
        "11:00",
        "13:00",
    )


@pytest.mark.parametrize(
    ("first", "last", "times"),
    [
        (5, 4, {}),  # ends before it starts
        (5, 5, {"start": "12:00", "end": "12:00"}),  # empty
        (5, 5, {"start": "24:00"}),
        (1, 62, {}),  # more than 60 days apart
        (1, 2, {"start": "9:00"}),
    ],
)
def test_invalid_periods_are_refused(client, asha, sid, first, last, times):
    assert (
        add_period(client, asha, sid, day(first), day(last), **times).status_code == 422
    )


def test_periods_may_touch_but_not_overlap(client, asha, sid, period):
    overlap = add_period(client, asha, sid, day(20), day(22))
    assert overlap.status_code == 422
    assert code(overlap) == "exam_periods_overlap"
    touching = add_period(client, asha, sid, day(21), day(22))
    assert touching.status_code == 201


def test_at_most_four_periods(client, asha, sid):
    for n in range(4):
        assert (
            add_period(client, asha, sid, day(n * 3 + 1), day(n * 3 + 2)).status_code
            == 201
        )
    response = add_period(client, asha, sid, day(30), day(31))
    assert response.status_code == 409
    assert code(response) == "too_many_exam_periods"


def test_period_dates_follow_the_semester_rules(client, asha, sid):
    assert (
        code(add_period(client, asha, sid, day(-1), day(2))) == "date_before_semester"
    )
    assert (
        code(add_period(client, asha, sid, day(360), day(370))) == "date_too_far_ahead"
    )


def patch_period(client, person, sid, pid, first, last, base, **times):
    body = {"start_date": str(first), "end_date": str(last), "base_version": base}
    return client.patch(
        f"{BASE}/{sid}/exam-periods/{pid}", headers=person.headers, json=body | times
    )


def test_moving_a_period_invalidates_exam_readiness(client, asha, sid, period):
    pid = period["id"]
    confirmed = confirm(client, asha, sid, pid, 0).json()["period"]
    assert confirmed["ready"] is True

    same = patch_period(client, asha, sid, pid, day(10), day(20), base=0)
    assert same.status_code == 200
    assert same.json()["period"]["ready"] is True  # nothing changed

    moved = patch_period(client, asha, sid, pid, day(10), day(21), base=0)
    assert moved.status_code == 200
    body = moved.json()["period"]
    assert (body["revision"], body["version"], body["ready"]) == (1, 1, False)

    stale = patch_period(client, asha, sid, pid, day(10), day(22), base=0)
    assert stale.status_code == 409
    assert code(stale) == "stale_version"


def test_period_cannot_shrink_past_its_exams(client, asha, sid, period):
    pid = period["id"]
    saved = save_exams(client, asha, sid, pid, [exam(day(15), "09:00", "12:00")], 0)
    response = patch_period(
        client, asha, sid, pid, day(10), day(14), base=saved.json()["period"]["version"]
    )
    assert response.status_code == 422
    assert response.json()["detail"] == {"code": "exams_outside_period", "exams": [0]}


def test_deleting_a_period_deletes_its_exams(client, asha, sid, period, app_conn):
    pid = period["id"]
    save_exams(client, asha, sid, pid, [exam(day(15), "09:00", "12:00")], 0)
    response = client.delete(f"{BASE}/{sid}/exam-periods/{pid}", headers=asha.headers)
    assert response.status_code == 204
    left = app_conn.execute(
        "SELECT count(*) FROM app.exams WHERE period_id = %s", (pid,)
    ).fetchone()[0]
    assert left == 0


# --- Exams and readiness -------------------------------------------------


def test_save_and_confirm_exams_in_one_request(client, asha, sid, period):
    pid = period["id"]
    response = save_exams(
        client,
        asha,
        sid,
        pid,
        [
            exam(day(12), "14:00", "17:00", "Maths", room=" Hall 2 "),
            exam(day(11), "09:00", "12:00"),
        ],
        base=0,
        confirm=True,
    )
    assert response.status_code == 200
    body = response.json()
    assert (body["period"]["revision"], body["period"]["ready"]) == (1, True)
    assert [(e["date"], e["subject"], e["room"]) for e in body["exams"]] == [
        (str(day(11)), "Physics", None),
        (str(day(12)), "Maths", "Hall 2"),
    ]


def test_subject_edits_keep_readiness_and_time_edits_do_not(client, asha, sid, period):
    pid = period["id"]
    body = save_exams(
        client, asha, sid, pid, [exam(day(11), "09:00", "12:00")], 0, confirm=True
    ).json()
    exam_id = body["exams"][0]["id"]

    renamed = save_exams(
        client,
        asha,
        sid,
        pid,
        [exam(day(11), "09:00", "12:00", "Physics II", id=exam_id)],
        base=body["period"]["version"],
    ).json()
    assert renamed["period"]["ready"] is True
    assert renamed["period"]["version"] == body["period"]["version"] + 1

    moved = save_exams(
        client,
        asha,
        sid,
        pid,
        [exam(day(11), "10:00", "13:00", "Physics II", id=exam_id)],
        base=renamed["period"]["version"],
    ).json()
    assert moved["period"]["ready"] is False
    assert moved["exams"][0]["id"] == exam_id

    stale = confirm(client, asha, sid, pid, moved["period"]["revision"] - 1)
    assert stale.status_code == 409 and code(stale) == "stale_revision"
    assert confirm(client, asha, sid, pid, moved["period"]["revision"]).json()[
        "period"
    ]["ready"]


def test_deleting_an_exam_invalidates_readiness(client, asha, sid, period):
    """AC-29, exam variant: the deleted interval cannot become Free."""
    pid = period["id"]
    body = save_exams(
        client, asha, sid, pid, [exam(day(11), "10:00", "11:00")], 0, confirm=True
    ).json()
    emptied = save_exams(client, asha, sid, pid, [], body["period"]["version"]).json()
    assert emptied["period"]["ready"] is False
    assert emptied["exams"] == []


def test_exam_and_regular_readiness_are_independent(client, asha, sid, period):
    """AC-29: editing one timetable does not change the other's readiness."""
    pid = period["id"]
    week = client.put(
        f"{BASE}/{sid}/classes",
        headers=asha.headers,
        json={
            "base_version": 0,
            "confirm": True,
            "classes": [
                {"weekday": 1, "start": "10:00", "end": "11:00", "subject": "Physics"}
            ],
        },
    ).json()["semester"]
    save_exams(
        client, asha, sid, pid, [exam(day(11), "10:00", "11:00")], 0, confirm=True
    )

    after_exam_edit = semester_of(client, asha, sid)
    assert after_exam_edit["ready"] is True
    assert after_exam_edit["revision"] == week["revision"]

    client.put(
        f"{BASE}/{sid}/classes",
        headers=asha.headers,
        json={"base_version": week["version"], "classes": []},
    )
    exams_now = client.get(
        f"{BASE}/{sid}/exam-periods/{pid}", headers=asha.headers
    ).json()["period"]
    assert exams_now["ready"] is True
    assert semester_of(client, asha, sid)["ready"] is False


def test_changing_the_time_zone_invalidates_exam_readiness(client, asha, sid, period):
    pid = period["id"]
    confirm(client, asha, sid, pid, 0)
    semester = semester_of(client, asha, sid)
    response = client.patch(
        f"{BASE}/{sid}",
        headers=asha.headers,
        json={"timezone": "Europe/London", "base_version": semester["version"]},
    )
    assert response.status_code == 200
    after = client.get(f"{BASE}/{sid}/exam-periods/{pid}", headers=asha.headers).json()
    assert after["period"]["ready"] is False
    assert after["period"]["start"] == "00:00"  # wall-clock times are kept


def test_exams_must_lie_inside_their_period(client, asha, sid, period):
    response = save_exams(
        client,
        asha,
        sid,
        period["id"],
        [exam(day(11), "09:00", "10:00"), exam(day(21), "09:00", "10:00")],
        0,
    )
    assert response.status_code == 422
    assert response.json()["detail"] == {"code": "exams_outside_period", "exams": [1]}


def test_overlapping_exams_are_refused_and_touching_ones_allowed(
    client, asha, sid, period
):
    pid = period["id"]
    overlap = save_exams(
        client,
        asha,
        sid,
        pid,
        [
            exam(day(11), "09:00", "11:00"),
            exam(day(11), "12:00", "13:00"),
            exam(day(11), "10:00", "12:00"),
        ],
        0,
    )
    assert overlap.status_code == 422
    assert overlap.json()["detail"] == {
        "code": "exams_overlap",
        "overlaps": [[0, 2]],
    }
    touching = save_exams(
        client,
        asha,
        sid,
        pid,
        [exam(day(11), "09:00", "10:00"), exam(day(11), "10:00", "11:00")],
        0,
    )
    assert touching.status_code == 200


def test_two_exams_can_swap_times_keeping_their_ids(client, asha, sid, period):
    pid = period["id"]
    body = save_exams(
        client,
        asha,
        sid,
        pid,
        [exam(day(11), "09:00", "10:00", "A"), exam(day(11), "10:00", "11:00", "B")],
        0,
        confirm=True,
    ).json()
    a, b = body["exams"]
    swapped = save_exams(
        client,
        asha,
        sid,
        pid,
        [
            exam(day(11), "10:00", "11:00", "A", id=a["id"]),
            exam(day(11), "09:00", "10:00", "B", id=b["id"]),
        ],
        body["period"]["version"],
    )
    assert swapped.status_code == 200
    assert [(e["subject"], e["start"]) for e in swapped.json()["exams"]] == [
        ("B", "09:00"),
        ("A", "10:00"),
    ]
    # The same busy times in a different order keep readiness.
    assert swapped.json()["period"]["ready"] is True


def test_unknown_or_repeated_exam_ids_are_refused(client, asha, sid, period):
    pid = period["id"]
    unknown = save_exams(
        client,
        asha,
        sid,
        pid,
        [exam(day(11), "09:00", "10:00", id="00000000-0000-4000-8000-000000000000")],
        0,
    )
    assert code(unknown) == "unknown_exam"
    body = save_exams(client, asha, sid, pid, [exam(day(11), "09:00", "10:00")], 0)
    exam_id = body.json()["exams"][0]["id"]
    twice = save_exams(
        client,
        asha,
        sid,
        pid,
        [
            exam(day(11), "09:00", "10:00", id=exam_id),
            exam(day(12), "09:00", "10:00", id=exam_id),
        ],
        body.json()["period"]["version"],
    )
    assert code(twice) == "duplicate_exam_id"


def test_stale_exam_save_is_refused(client, asha, sid, period):
    pid = period["id"]
    save_exams(client, asha, sid, pid, [exam(day(11), "09:00", "10:00")], 0)
    stale = save_exams(client, asha, sid, pid, [], 0)
    assert stale.status_code == 409
    assert code(stale) == "stale_version"


def test_invalid_exams_are_refused(client, asha, sid, period):
    for bad in (
        exam(day(11), "10:00", "09:00"),
        exam(day(11), "10:00", "10:00"),
        exam(day(11), "09:00", "10:00", ""),
        exam(day(11), "09:00", "10:00", room="x" * 61),
    ):
        assert save_exams(client, asha, sid, period["id"], [bad], 0).status_code == 422


# --- Access ----------------------------------------------------------------


def test_nobody_else_can_read_or_change_exams(client, asha, ravi, sid, period):
    """AC-28: another user gets the same 404 as for a missing semester."""
    pid = period["id"]
    save_exams(client, asha, sid, pid, [exam(day(11), "09:00", "10:00", "Secret")], 0)
    path = f"{BASE}/{sid}/exam-periods"
    for response in (
        client.get(path, headers=ravi.headers),
        client.get(f"{path}/{pid}", headers=ravi.headers),
        add_period(client, ravi, sid, day(30), day(31)),
        patch_period(client, ravi, sid, pid, day(10), day(25), base=1),
        save_exams(client, ravi, sid, pid, [], 1),
        confirm(client, ravi, sid, pid, 1),
        client.delete(f"{path}/{pid}", headers=ravi.headers),
    ):
        assert response.status_code == 404
        assert code(response) == "semester_not_found"
        assert "Secret" not in response.text

    own = start_semester(client, ravi)["id"]
    response = client.get(f"{BASE}/{own}/exam-periods/{pid}", headers=ravi.headers)
    assert response.status_code == 404
    assert code(response) == "exam_period_not_found"
    assert len(client.get(path, headers=asha.headers).json()[0]["exams"]) == 1


def test_ended_semester_exams_are_read_only(client, asha, sid, period):
    pid = period["id"]
    client.post(f"{BASE}/{sid}/end", headers=asha.headers)
    assert (
        client.get(f"{BASE}/{sid}/exam-periods", headers=asha.headers).status_code
        == 200
    )
    for response in (
        add_period(client, asha, sid, day(30), day(31)),
        save_exams(client, asha, sid, pid, [], 0),
        confirm(client, asha, sid, pid, 0),
        client.delete(f"{BASE}/{sid}/exam-periods/{pid}", headers=asha.headers),
    ):
        assert response.status_code == 409
        assert code(response) == "semester_ended"
