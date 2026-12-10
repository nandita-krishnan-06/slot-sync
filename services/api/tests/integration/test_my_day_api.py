"""The owner's day for Home's Today list (Task 029e; decision D13)."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from tests.integration.test_availability_facts import Student, monday

pytestmark = pytest.mark.integration


def my_day(client, person, on: date | None = None) -> dict:
    params = {} if on is None else {"date": str(on)}
    response = client.get("/api/v1/me/day", headers=person.headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def summary(day: dict) -> list[tuple]:
    return [(i["kind"], i["start"], i["end"], i["status"]) for i in day["items"]]


def test_without_a_semester_only_blocks_show(client, make_person):
    asha = make_person()
    on = monday()
    client.post(
        "/api/v1/me/busy-blocks",
        headers=asha.headers,
        json={
            "start_date": str(on - timedelta(days=1)),
            "start": "22:00",
            "end_date": str(on),
            "end": "01:00",
            "label": "Night shift",
        },
    )
    day = my_day(client, asha, on)
    assert (day["timezone"], day["semester_ready"]) == ("Asia/Kolkata", None)
    assert [(i["start"], i["end"], i["title"]) for i in day["items"]] == [
        ("00:00", "01:00", "Night shift")
    ]


def test_cancelled_classes_holidays_and_exams(client, make_person):
    asha = make_person()
    me = Student(client, asha)
    first, second, third = monday(1), monday(2), monday(3)
    morning, afternoon = me.week((1, "09:00", "10:00"), (1, "14:00", "15:00"))

    me.call("PUT", f"/api/v1/me/semesters/{me.sid}/cancellations/{morning}/{first}")
    assert summary(my_day(client, asha, first)) == [
        ("class", "09:00", "10:00", "cancelled"),
        ("class", "14:00", "15:00", "on"),
    ]

    holiday = me.call(
        "POST",
        f"/api/v1/me/semesters/{me.sid}/holidays",
        json={"first_day": str(second), "last_day": str(second), "label": "Pongal"},
    )
    day = my_day(client, asha, second)
    assert day["holiday"] == {"id": holiday["id"], "label": "Pongal"}
    assert {i["status"] for i in day["items"]} == {"holiday"}

    period = me.exam_period(third, "14:30", third + timedelta(days=4), "24:00")
    me.exams(period, (third, "15:00", "16:00"))
    day = my_day(client, asha, third)
    assert day["exam_period"] == {"id": period["id"], "ready": False}
    assert day["semester_ready"] is True
    assert summary(day) == [
        ("class", "09:00", "10:00", "on"),
        ("class", "14:00", "14:30", "on"),  # exams take over at 14:30
        ("exam", "15:00", "16:00", "on"),
    ]
    assert my_day(client, asha, third + timedelta(days=7))["exam_period"] is None
    assert afternoon in {i["id"] for i in day["items"]}


def test_a_class_wholly_inside_exams_is_shown_as_replaced(client, make_person):
    asha = make_person()
    me = Student(client, asha)
    on = monday()
    me.week((1, "09:00", "10:00"))
    me.exam_period(on, "00:00", on, "24:00")
    assert summary(my_day(client, asha, on)) == [
        ("class", "09:00", "10:00", "replaced_by_exams")
    ]


def test_defaults_to_today_in_the_semesters_zone(client, make_person):
    asha = make_person()
    client.post(
        "/api/v1/me/semesters",
        headers=asha.headers,
        json={"year": 1, "term": 1, "timezone": "Pacific/Auckland"},
    )
    day = my_day(client, asha)
    assert day["timezone"] == "Pacific/Auckland"
    assert day["date"] == str(datetime.now(ZoneInfo("Pacific/Auckland")).date())
