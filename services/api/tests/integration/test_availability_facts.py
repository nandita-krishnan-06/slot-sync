"""Schedule facts from the database through the resolver (Task 029e).

The acceptance cases AC-09, AC-10, AC-11 and AC-29 again, this time built
through the real API and read back by `load.py`, so the tables, the loader
and the engine are checked together. Dates are next week's, in the fixture
zone Asia/Kolkata, because a semester starts when it is created.
"""

from collections.abc import Iterator
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.availability.intervals import Interval
from app.availability.load import load_person_facts
from app.availability.search import Outcome, SearchRequest, find_windows
from app.db.session import make_engine
from tests.integration.conftest import required

pytestmark = pytest.mark.integration

KOLKATA = ZoneInfo("Asia/Kolkata")
BASE = "/api/v1/me/semesters"


def monday(weeks_ahead: int = 1) -> date:
    today = datetime.now(KOLKATA).date()
    return today + timedelta(days=7 - today.weekday() + 7 * (weeks_ahead - 1))


def at(day: date, hhmm: str) -> datetime:
    hours, minutes = map(int, hhmm.split(":"))
    return datetime(day.year, day.month, day.day, hours, minutes, tzinfo=KOLKATA)


def iv(day: date, start: str, end: str) -> Interval:
    return Interval(at(day, start), at(day, end))


@pytest.fixture
def db() -> Iterator[Session]:
    engine = make_engine(required("DATABASE_URL"))
    with Session(engine) as session:
        yield session
    engine.dispose()


@pytest.fixture
def user_id(app_conn):
    def find(person):
        return app_conn.execute(
            "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
        ).fetchone()[0]

    return find


class Student:
    """One person's schedule, written through the API."""

    def __init__(self, client, person):
        self.client, self.person = client, person
        response = client.post(
            BASE, headers=person.headers, json={"year": 1, "term": 1}
        )
        assert response.status_code == 201
        self.sid = response.json()["semester"]["id"]
        self.version = 0

    def call(self, method, path, **kwargs):
        response = self.client.request(
            method, path, headers=self.person.headers, **kwargs
        )
        assert response.status_code < 300, response.text
        return response.json() if response.content else None

    def week(self, *classes, confirm=True) -> list[str]:
        body = self.call(
            "PUT",
            f"{BASE}/{self.sid}/classes",
            json={
                "base_version": self.version,
                "confirm": confirm,
                "classes": [
                    {"weekday": w, "start": s, "end": e, "subject": "Physics"}
                    for w, s, e in classes
                ],
            },
        )
        self.version = body["semester"]["version"]
        return [c["id"] for c in body["classes"]]

    def exam_period(self, first: date, start: str, last: date, end: str) -> dict:
        body = self.call(
            "POST",
            f"{BASE}/{self.sid}/exam-periods",
            json={
                "start_date": str(first),
                "start": start,
                "end_date": str(last),
                "end": end,
            },
        )
        return body["period"]

    def exams(self, period: dict, *exams, confirm=False) -> dict:
        body = self.call(
            "PUT",
            f"{BASE}/{self.sid}/exam-periods/{period['id']}/exams",
            json={
                "base_version": period["version"],
                "confirm": confirm,
                "exams": [
                    {"date": str(d), "start": s, "end": e, "subject": "Exam"}
                    for d, s, e in exams
                ],
            },
        )
        return body["period"]

    def block(self, day: date, start: str, end: str, end_day: date | None = None):
        self.call(
            "POST",
            "/api/v1/me/busy-blocks",
            json={
                "start_date": str(day),
                "start": start,
                "end_date": str(end_day or day),
                "end": end,
                "label": "Private",
            },
        )


def search(db, user_id, window: Interval, minimum: int):
    facts = load_person_facts(db, [user_id], window)
    return find_windows(facts, SearchRequest(window, timedelta(minutes=minimum)))


def test_ac09_exams_replace_classes_and_blocks_stay_busy(
    client, make_person, db, user_id
):
    asha = make_person()
    me = Student(client, asha)
    day = monday()
    me.week((1, "11:00", "12:00"))
    period = me.exam_period(day, "11:00", day, "13:00")
    me.block(day, "12:00", "12:30")
    window = iv(day, "10:00", "13:00")

    result = search(db, user_id(asha), window, 30)
    assert result.windows == (iv(day, "10:00", "11:00"),)
    assert result.outcome is Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE

    me.exams(period, (day, "11:30", "12:00"), confirm=True)
    result = search(db, user_id(asha), window, 30)
    assert result.windows == (iv(day, "10:00", "11:30"), iv(day, "12:30", "13:00"))
    assert result.outcome is Outcome.WINDOWS


def test_ac10_cancellation_and_holiday(client, make_person, db, user_id):
    asha = make_person()
    me = Student(client, asha)
    first, second, third = monday(1), monday(2), monday(3)
    (physics,) = me.week((1, "10:00", "11:00"))
    me.call("PUT", f"{BASE}/{me.sid}/cancellations/{physics}/{first}")
    me.call(
        "POST",
        f"{BASE}/{me.sid}/holidays",
        json={"first_day": str(second), "last_day": str(second)},
    )
    me.block(second, "10:30", "10:45")

    assert search(db, user_id(asha), iv(first, "10:00", "11:00"), 15).windows == (
        iv(first, "10:00", "11:00"),
    )
    assert search(db, user_id(asha), iv(second, "10:00", "11:00"), 15).windows == (
        iv(second, "10:00", "10:30"),
        iv(second, "10:45", "11:00"),
    )
    unaffected = search(db, user_id(asha), iv(third, "10:00", "11:00"), 15)
    assert unaffected.windows == ()
    assert unaffected.outcome is Outcome.NO_MATCH


def test_ac11_overlapping_blocks_join(client, make_person, db, user_id):
    asha = make_person()
    me = Student(client, asha)
    day = monday()
    me.week()
    me.block(day, "12:00", "13:00")
    me.block(day, "12:30", "14:00")
    window = iv(day, "11:00", "15:00")
    facts = load_person_facts(db, [user_id(asha)], window)[user_id(asha)]
    assert facts.busy == (iv(day, "12:00", "14:00"),)
    assert search(db, user_id(asha), window, 30).windows == (
        iv(day, "11:00", "12:00"),
        iv(day, "14:00", "15:00"),
    )


@pytest.mark.parametrize("timetable", ["regular", "exams"])
def test_ac29_deleted_then_moved(client, make_person, db, user_id, timetable):
    asha = make_person()
    me = Student(client, asha)
    day = monday()
    window = iv(day, "10:00", "11:00")
    me.block(day, "10:15", "10:30")
    if timetable == "regular":
        me.week((1, "10:00", "11:00"))
        me.week(confirm=False)  # delete the class, replacement unfinished
    else:
        me.week((1, "10:00", "11:00"))  # replaced by the exams anyway
        period = me.exam_period(day, "00:00", day, "24:00")
        period = me.exams(period, (day, "10:00", "11:00"), confirm=True)
        period = me.exams(period)  # delete the exam

    unfinished = search(db, user_id(asha), window, 15)
    assert unfinished.windows == ()
    assert unfinished.outcome is Outcome.INSUFFICIENT_INFORMATION

    if timetable == "regular":
        me.week((1, "11:00", "12:00"))
    else:
        me.exams(period, (day, "11:00", "12:00"), confirm=True)
    moved = search(db, user_id(asha), window, 15)
    assert moved.windows == (iv(day, "10:00", "10:15"), iv(day, "10:30", "11:00"))
    assert moved.outcome is Outcome.WINDOWS


def test_loader_reads_everyone_in_a_fixed_number_of_queries(
    client, make_person, db, user_id
):
    """Seven queries for one person or three, and no private column (D10, D14)."""
    people = [make_person(), make_person("Ravi Iyer"), make_person("Meera Das")]
    day = monday()
    for n, person in enumerate(people):
        me = Student(client, person)
        me.week((1, "09:00", "10:00"), (2, "09:00", "10:00"))
        me.block(day, f"1{n + 1}:00", f"1{n + 1}:30")
    window = iv(day, "00:00", "23:00")
    ids = [user_id(p) for p in people]

    statements: list[str] = []

    def record(conn, cursor, statement, *args):
        statements.append(statement)

    engine = db.get_bind()
    event.listen(engine, "before_cursor_execute", record)
    try:
        one = load_person_facts(db, ids[:1], window)
        count_one = len(statements)
        everyone = load_person_facts(db, ids, window)
        count_all = len(statements) - count_one
    finally:
        event.remove(engine, "before_cursor_execute", record)

    assert count_one == count_all == 7
    assert one[ids[0]] == everyone[ids[0]]
    for n, uid in enumerate(ids):
        assert everyone[uid].busy == (
            iv(day, "09:00", "10:00"),
            iv(day, f"1{n + 1}:00", f"1{n + 1}:30"),
        )
    sql = " ".join(statements).lower()
    for private in ("label", "subject", "classroom", "room"):
        assert private not in sql
