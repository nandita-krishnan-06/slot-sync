"""Class cancellations and personal academic holidays (Task 029b; TT-04)."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

pytestmark = pytest.mark.integration

BASE = "/api/v1/me/semesters"


def code(response) -> str:
    return response.json()["detail"]["code"]


def today() -> date:
    return datetime.now(ZoneInfo("Asia/Kolkata")).date()


def next_weekday(weekday: int, after: date | None = None) -> date:
    """The first date strictly after `after` (default today) on ISO weekday."""
    day = (after or today()) + timedelta(days=1)
    while day.isoweekday() != weekday:
        day += timedelta(days=1)
    return day


def start_semester(client, person) -> dict:
    response = client.post(BASE, headers=person.headers, json={"year": 1, "term": 1})
    assert response.status_code == 201
    return response.json()["semester"]


def cls(weekday, start, end, subject="Physics", **extra) -> dict:
    return {"weekday": weekday, "start": start, "end": end, "subject": subject} | extra


def save(client, person, sid, classes, base, confirm=False) -> dict:
    response = client.put(
        f"{BASE}/{sid}/classes",
        headers=person.headers,
        json={"base_version": base, "confirm": confirm, "classes": classes},
    )
    assert response.status_code == 200, response.text
    return response.json()


def cancel(client, person, sid, class_id, day):
    return client.put(
        f"{BASE}/{sid}/cancellations/{class_id}/{day}", headers=person.headers
    )


def restore(client, person, sid, class_id, day):
    return client.delete(
        f"{BASE}/{sid}/cancellations/{class_id}/{day}", headers=person.headers
    )


def cancellations(client, person, sid) -> list:
    response = client.get(f"{BASE}/{sid}/cancellations", headers=person.headers)
    assert response.status_code == 200
    return [(c["class_id"], c["date"]) for c in response.json()]


def semester_of(client, person, sid) -> dict:
    return client.get(f"{BASE}/{sid}", headers=person.headers).json()["semester"]


@pytest.fixture
def asha(make_person):
    return make_person()


@pytest.fixture
def ravi(make_person):
    return make_person("Ravi Iyer")


@pytest.fixture
def week(client, asha):
    """Asha's confirmed week: Monday Physics, Wednesday Maths."""
    sid = start_semester(client, asha)["id"]
    body = save(
        client,
        asha,
        sid,
        [cls(1, "09:00", "10:00"), cls(3, "11:00", "12:00", "Maths")],
        base=0,
        confirm=True,
    )
    monday, wednesday = (c["id"] for c in body["classes"])
    return sid, monday, wednesday, body


# --- Cancellations -----------------------------------------------------------


def test_cancel_and_restore_keep_readiness(client, asha, week):
    sid, monday, _, body = week
    day = next_weekday(1)
    assert cancel(client, asha, sid, monday, day).status_code == 204
    assert cancel(client, asha, sid, monday, day).status_code == 204  # repeat
    assert cancellations(client, asha, sid) == [(monday, day.isoformat())]

    semester = semester_of(client, asha, sid)
    assert semester["ready"] is True
    assert semester["revision"] == body["semester"]["revision"]
    assert semester["version"] == body["semester"]["version"]

    assert restore(client, asha, sid, monday, day).status_code == 204
    assert restore(client, asha, sid, monday, day).status_code == 204  # repeat
    assert cancellations(client, asha, sid) == []


def test_cancellations_are_listed_by_date(client, asha, week):
    sid, monday, wednesday, _ = week
    later = next_weekday(1, next_weekday(1))
    first_wednesday = next_weekday(3)
    cancel(client, asha, sid, monday, later)
    cancel(client, asha, sid, wednesday, first_wednesday)
    assert cancellations(client, asha, sid) == [
        (wednesday, first_wednesday.isoformat()),
        (monday, later.isoformat()),
    ]


def test_date_must_fall_on_the_class_weekday(client, asha, week):
    sid, monday, _, _ = week
    response = cancel(client, asha, sid, monday, next_weekday(2))
    assert response.status_code == 422
    assert code(response) == "not_class_weekday"


def test_dates_before_the_semester_or_over_a_year_ahead_are_refused(client, asha, week):
    sid, monday, _, _ = week
    last_monday = next_weekday(1) - timedelta(days=14)
    assert code(cancel(client, asha, sid, monday, last_monday)) == (
        "date_before_semester"
    )
    far = next_weekday(1, today() + timedelta(days=366))
    response = cancel(client, asha, sid, monday, far)
    assert response.status_code == 422
    assert code(response) == "date_too_far_ahead"


def test_unknown_class_is_not_found(client, asha, week):
    sid, _, _, _ = week
    response = cancel(
        client, asha, sid, "00000000-0000-4000-8000-000000000000", next_weekday(1)
    )
    assert response.status_code == 404
    assert code(response) == "class_not_found"


def test_nobody_else_can_read_or_change_cancellations(client, asha, ravi, week):
    """AC-28: an unrelated person, like any other user, gets the same 404."""
    sid, monday, _, _ = week
    day = next_weekday(1)
    cancel(client, asha, sid, monday, day)
    for response in (
        client.get(f"{BASE}/{sid}/cancellations", headers=ravi.headers),
        cancel(client, ravi, sid, monday, next_weekday(1, day)),
        restore(client, ravi, sid, monday, day),
    ):
        assert response.status_code == 404
        assert code(response) == "semester_not_found"
    assert cancellations(client, asha, sid) == [(monday, day.isoformat())]


def test_class_in_another_semester_is_not_found(client, asha, ravi, week):
    _, monday, _, _ = week
    own = start_semester(client, ravi)["id"]
    response = cancel(client, ravi, own, monday, next_weekday(1))
    assert response.status_code == 404
    assert code(response) == "class_not_found"


def test_week_save_keeps_or_drops_cancellations(client, asha, week):
    """Same weekday, new time: kept. New weekday: dropped. Deleted: dropped."""
    sid, monday, wednesday, body = week
    cancel(client, asha, sid, monday, next_weekday(1))
    cancel(client, asha, sid, wednesday, next_weekday(3))

    version = body["semester"]["version"]
    body = save(
        client,
        asha,
        sid,
        [
            cls(1, "14:00", "15:00", id=monday),
            cls(4, "11:00", "12:00", "Maths", id=wednesday),
        ],
        base=version,
    )
    assert cancellations(client, asha, sid) == [(monday, next_weekday(1).isoformat())]

    save(client, asha, sid, [], base=body["semester"]["version"])
    assert cancellations(client, asha, sid) == []


def test_ended_semester_is_read_only(client, asha, week):
    sid, monday, _, _ = week
    day = next_weekday(1)
    cancel(client, asha, sid, monday, day)
    assert client.post(f"{BASE}/{sid}/end", headers=asha.headers).status_code == 200
    assert cancellations(client, asha, sid) == [(monday, day.isoformat())]
    for response in (
        cancel(client, asha, sid, monday, next_weekday(1, day)),
        restore(client, asha, sid, monday, day),
    ):
        assert response.status_code == 409
        assert code(response) == "semester_ended"


def test_at_most_200_cancellations_per_semester(client, asha, week, app_conn):
    sid, monday, _, _ = week
    first = next_weekday(1)
    # Seed directly: the limit counts rows, whatever their dates.
    app_conn.execute(
        "INSERT INTO app.class_cancellations (class_id, local_date) "
        "SELECT %s, %s::date + n FROM generate_series(1, 200) AS n",
        (monday, first),
    )
    response = cancel(client, asha, sid, monday, first)
    assert response.status_code == 409
    assert code(response) == "too_many_cancellations"
    # Repeating an existing cancellation is still fine.
    assert (
        cancel(client, asha, sid, monday, first + timedelta(days=7)).status_code == 204
    )


# --- Holidays ----------------------------------------------------------------


def holidays(client, person, sid):
    return client.get(f"{BASE}/{sid}/holidays", headers=person.headers)


def add_holiday(client, person, sid, first, last, label=None):
    body = {"first_day": str(first), "last_day": str(last)}
    if label is not None:
        body["label"] = label
    return client.post(f"{BASE}/{sid}/holidays", headers=person.headers, json=body)


def test_add_change_and_delete_a_holiday(client, asha, week):
    sid, _, _, body = week
    first = today() + timedelta(days=10)
    added = add_holiday(client, asha, sid, first, first + timedelta(days=4), " Diwali ")
    assert added.status_code == 201
    holiday = added.json()
    assert holiday["label"] == "Diwali"
    assert holidays(client, asha, sid).json() == [holiday]

    changed = client.put(
        f"{BASE}/{sid}/holidays/{holiday['id']}",
        headers=asha.headers,
        json={"first_day": str(first), "last_day": str(first), "label": ""},
    )
    assert changed.status_code == 200
    assert changed.json() == holiday | {"last_day": str(first), "label": None}

    semester = semester_of(client, asha, sid)
    assert semester["ready"] is True
    assert semester["version"] == body["semester"]["version"]

    deleted = client.delete(
        f"{BASE}/{sid}/holidays/{holiday['id']}", headers=asha.headers
    )
    assert deleted.status_code == 204
    assert holidays(client, asha, sid).json() == []


def test_holidays_are_listed_by_first_day(client, asha, week):
    sid, _, _, _ = week
    late = add_holiday(
        client, asha, sid, today() + timedelta(days=30), today() + timedelta(days=31)
    )
    early = add_holiday(
        client, asha, sid, today() + timedelta(days=2), today() + timedelta(days=40)
    )
    assert [h["id"] for h in holidays(client, asha, sid).json()] == [
        early.json()["id"],
        late.json()["id"],
    ]


@pytest.mark.parametrize(
    ("first", "last", "label"),
    [
        (5, 4, None),  # ends before it starts
        (1, 61, None),  # 61 days
        (1, 2, "a" * 81),
        (1, 2, "tab\there"),
    ],
)
def test_invalid_holidays_are_refused(client, asha, week, first, last, label):
    sid, _, _, _ = week
    response = add_holiday(
        client,
        asha,
        sid,
        today() + timedelta(days=first),
        today() + timedelta(days=last),
        label,
    )
    assert response.status_code == 422


def test_sixty_days_is_the_longest_holiday(client, asha, week):
    sid, _, _, _ = week
    first = today() + timedelta(days=1)
    assert (
        add_holiday(client, asha, sid, first, first + timedelta(days=59)).status_code
        == 201
    )


def test_holiday_dates_follow_the_semester_rules(client, asha, week):
    sid, _, _, _ = week
    response = add_holiday(client, asha, sid, today() - timedelta(days=1), today())
    assert code(response) == "date_before_semester"
    far = today() + timedelta(days=367)
    assert code(add_holiday(client, asha, sid, far, far)) == "date_too_far_ahead"


def test_nobody_else_can_read_or_change_holidays(client, asha, ravi, week):
    sid, _, _, _ = week
    day = today() + timedelta(days=3)
    holiday = add_holiday(client, asha, sid, day, day, "Private trip").json()
    path = f"{BASE}/{sid}/holidays/{holiday['id']}"
    body = {"first_day": str(day), "last_day": str(day)}
    for response in (
        holidays(client, ravi, sid),
        add_holiday(client, ravi, sid, day, day),
        client.put(path, headers=ravi.headers, json=body),
        client.delete(path, headers=ravi.headers),
    ):
        assert response.status_code == 404
        assert code(response) == "semester_not_found"
        assert "Private trip" not in response.text

    # Asha's holiday id under Ravi's own semester is simply not found.
    own = start_semester(client, ravi)["id"]
    response = client.delete(
        f"{BASE}/{own}/holidays/{holiday['id']}", headers=ravi.headers
    )
    assert response.status_code == 404
    assert code(response) == "holiday_not_found"
    assert holidays(client, asha, sid).json() == [holiday]


def test_at_most_50_holidays_per_semester(client, asha, week, app_conn):
    sid, _, _, _ = week
    day = today() + timedelta(days=1)
    app_conn.execute(
        "INSERT INTO app.academic_holidays (semester_id, first_day, last_day) "
        "SELECT %s, %s, %s FROM generate_series(1, 50)",
        (sid, day, day),
    )
    response = add_holiday(client, asha, sid, day, day)
    assert response.status_code == 409
    assert code(response) == "too_many_holidays"


def test_holidays_on_an_ended_semester_are_read_only(client, asha, week):
    sid, _, _, _ = week
    day = today() + timedelta(days=1)
    holiday = add_holiday(client, asha, sid, day, day).json()
    client.post(f"{BASE}/{sid}/end", headers=asha.headers)
    assert holidays(client, asha, sid).json() == [holiday]
    response = client.delete(
        f"{BASE}/{sid}/holidays/{holiday['id']}", headers=asha.headers
    )
    assert response.status_code == 409
    assert code(response) == "semester_ended"


def test_deleting_a_semester_deletes_its_cancellations_and_holidays(
    client, asha, week, app_conn
):
    sid, monday, _, _ = week
    cancel(client, asha, sid, monday, next_weekday(1))
    day = today() + timedelta(days=1)
    add_holiday(client, asha, sid, day, day)
    assert client.delete(f"{BASE}/{sid}", headers=asha.headers).status_code == 204
    left = app_conn.execute(
        "SELECT (SELECT count(*) FROM app.class_cancellations WHERE class_id = %s)"
        " + (SELECT count(*) FROM app.academic_holidays WHERE semester_id = %s)",
        (monday, sid),
    ).fetchone()[0]
    assert left == 0
