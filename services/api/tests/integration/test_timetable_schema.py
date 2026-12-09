"""Database rules for semesters and timetable classes (Task 026a).

These checks run below the API, as the runtime role, to prove the database
itself refuses bad timetable data even if application code has a bug.
"""

import uuid

import psycopg
import pytest

pytestmark = pytest.mark.integration


def user_id(app_conn, person) -> uuid.UUID:
    row = app_conn.execute(
        "SELECT user_id FROM app.profiles WHERE username = %s", (person.username,)
    ).fetchone()
    return row[0]


def semester(app_conn, owner: uuid.UUID, year=1, term=1, ended=False) -> uuid.UUID:
    row = app_conn.execute(
        "INSERT INTO app.semesters (user_id, year, term, ended_at) "
        "VALUES (%s, %s, %s, CASE WHEN %s THEN now() END) RETURNING id",
        (owner, year, term, ended),
    ).fetchone()
    return row[0]


def add_class(app_conn, semester_id, weekday, start, end, subject="Physics"):
    app_conn.execute(
        "INSERT INTO app.timetable_classes "
        "(semester_id, weekday, start_minute, end_minute, subject) "
        "VALUES (%s, %s, %s, %s, %s)",
        (semester_id, weekday, start, end, subject),
    )


@pytest.fixture
def owner(app_conn, make_person) -> uuid.UUID:
    return user_id(app_conn, make_person())


def test_new_semester_defaults(app_conn, owner):
    sid = semester(app_conn, owner)
    row = app_conn.execute(
        "SELECT timezone, revision, confirmed_revision, ended_at "
        "FROM app.semesters WHERE id = %s",
        (sid,),
    ).fetchone()
    assert row == ("Asia/Kolkata", 0, None, None)


def test_touching_classes_are_allowed(app_conn, owner):
    sid = semester(app_conn, owner)
    add_class(app_conn, sid, 1, 600, 660)  # Monday 10:00-11:00
    add_class(app_conn, sid, 1, 660, 720)  # Monday 11:00-12:00
    add_class(app_conn, sid, 2, 600, 660)  # same time, another day
    add_class(app_conn, sid, 1, 1380, 1440)  # ends at 24:00
    add_class(app_conn, sid, 2, 0, 60)  # Tuesday 00:00 touches Monday 24:00
    count = app_conn.execute(
        "SELECT count(*) FROM app.timetable_classes WHERE semester_id = %s", (sid,)
    ).fetchone()[0]
    assert count == 5


@pytest.mark.parametrize(
    ("start", "end"),
    [
        (630, 690),  # starts inside
        (570, 630),  # ends inside
        (540, 720),  # contains
        (615, 645),  # contained
        (600, 660),  # exact duplicate
    ],
)
def test_overlapping_classes_are_refused(app_conn, owner, start, end):
    sid = semester(app_conn, owner)
    add_class(app_conn, sid, 3, 600, 660)
    with pytest.raises(psycopg.errors.ExclusionViolation):
        add_class(app_conn, sid, 3, start, end, subject="Chemistry")


def test_classes_in_different_semesters_never_conflict(app_conn, owner):
    old = semester(app_conn, owner, 1, 1, ended=True)
    new = semester(app_conn, owner, 1, 2)
    add_class(app_conn, old, 1, 600, 660)
    add_class(app_conn, new, 1, 600, 660)


@pytest.mark.parametrize(
    ("weekday", "start", "end"),
    [
        (0, 600, 660),  # no weekday 0
        (8, 600, 660),  # no weekday 8
        (1, 660, 600),  # ends before it starts
        (1, 600, 600),  # zero length
        (1, -10, 60),  # before midnight
        (1, 1400, 1450),  # crosses midnight
    ],
)
def test_invalid_times_are_refused(app_conn, owner, weekday, start, end):
    sid = semester(app_conn, owner)
    with pytest.raises(psycopg.errors.CheckViolation):
        add_class(app_conn, sid, weekday, start, end)


@pytest.mark.parametrize("subject", ["", " Physics", "Phys\nics", "x" * 81])
def test_invalid_subjects_are_refused(app_conn, owner, subject):
    sid = semester(app_conn, owner)
    with pytest.raises(psycopg.errors.CheckViolation):
        add_class(app_conn, sid, 1, 600, 660, subject=subject)


def test_one_active_semester_per_person(app_conn, owner):
    semester(app_conn, owner, 1, 1)
    with pytest.raises(psycopg.errors.UniqueViolation):
        semester(app_conn, owner, 1, 2)


def test_ended_semesters_do_not_block_a_new_one(app_conn, owner):
    semester(app_conn, owner, 1, 1, ended=True)
    semester(app_conn, owner, 1, 2, ended=True)
    semester(app_conn, owner, 2, 1)


def test_semester_number_is_unique_per_person(app_conn, owner, make_person):
    semester(app_conn, owner, 2, 1, ended=True)
    with pytest.raises(psycopg.errors.UniqueViolation):
        semester(app_conn, owner, 2, 1)
    # Someone else may use the same number.
    semester(app_conn, user_id(app_conn, make_person()), 2, 1)


@pytest.mark.parametrize(("year", "term"), [(0, 1), (7, 1), (1, 0), (1, 4)])
def test_semester_number_range(app_conn, owner, year, term):
    with pytest.raises(psycopg.errors.CheckViolation):
        semester(app_conn, owner, year, term)


@pytest.mark.parametrize(
    "assignment",
    [
        "confirmed_revision = 1",  # beyond the current revision
        "confirmed_revision = 0",  # without confirmed_at
        "confirmed_at = now()",  # without confirmed_revision
        "ended_at = started_at - interval '1 second'",
        "timezone = 'Asia/Kolkata; DROP'",
        "revision = -1",
        "revision = 1",  # version must keep up with revision
    ],
)
def test_inconsistent_semester_state_is_refused(app_conn, owner, assignment):
    sid = semester(app_conn, owner)
    with pytest.raises(psycopg.errors.CheckViolation):
        app_conn.execute(f"UPDATE app.semesters SET {assignment} WHERE id = %s", (sid,))


def test_confirmed_revision_matching_revision_is_ready(app_conn, owner):
    sid = semester(app_conn, owner)
    app_conn.execute(
        "UPDATE app.semesters SET revision = 2, version = 3, confirmed_revision = 2, "
        "confirmed_at = now() WHERE id = %s",
        (sid,),
    )


def test_deleting_an_account_removes_its_timetable(app_conn, owner):
    sid = semester(app_conn, owner)
    add_class(app_conn, sid, 1, 600, 660)
    app_conn.execute("DELETE FROM app.users WHERE id = %s", (owner,))
    assert (
        app_conn.execute(
            "SELECT count(*) FROM app.timetable_classes WHERE semester_id = %s", (sid,)
        ).fetchone()[0]
        == 0
    )
    assert (
        app_conn.execute(
            "SELECT count(*) FROM app.semesters WHERE id = %s", (sid,)
        ).fetchone()[0]
        == 0
    )


def test_a_save_may_swap_two_classes_when_the_check_is_deferred(app_conn, owner):
    sid = semester(app_conn, owner)
    add_class(app_conn, sid, 1, 540, 600, subject="Physics")
    add_class(app_conn, sid, 1, 600, 660, subject="Maths")
    with app_conn.transaction():
        app_conn.execute("SET CONSTRAINTS app.ex_timetable_classes_no_overlap DEFERRED")
        app_conn.execute(
            "UPDATE app.timetable_classes SET start_minute = 600, end_minute = 660 "
            "WHERE semester_id = %s AND subject = 'Physics'",
            (sid,),
        )
        app_conn.execute(
            "UPDATE app.timetable_classes SET start_minute = 540, end_minute = 600 "
            "WHERE semester_id = %s AND subject = 'Maths'",
            (sid,),
        )
    rows = app_conn.execute(
        "SELECT subject, start_minute FROM app.timetable_classes "
        "WHERE semester_id = %s ORDER BY start_minute",
        (sid,),
    ).fetchall()
    assert rows == [("Maths", 540), ("Physics", 600)]


def test_a_deferred_check_still_refuses_overlap_at_commit(app_conn, owner):
    sid = semester(app_conn, owner)
    add_class(app_conn, sid, 1, 540, 600)
    with pytest.raises(psycopg.errors.ExclusionViolation), app_conn.transaction():
        app_conn.execute("SET CONSTRAINTS app.ex_timetable_classes_no_overlap DEFERRED")
        add_class(app_conn, sid, 1, 570, 630, subject="Maths")
