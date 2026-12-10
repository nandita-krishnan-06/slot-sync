"""Regular-timetable resolver (Task 028b; decisions 071, 072, 074)."""

import uuid
from datetime import UTC, date, datetime

import pytest

from app.availability.intervals import Interval
from app.availability.localtime import zone
from app.availability.model import Segment, Status
from app.availability.regular import (
    SemesterFacts,
    WeeklyClass,
    class_occurrences,
)
from app.availability.resolver import person_facts
from app.availability.timeline import person_timeline

KOLKATA = zone("Asia/Kolkata")
MONDAY = date(2027, 1, 11)


def k(day: int, hour: int = 0, minute: int = 0, second: int = 0) -> datetime:
    """A January 2027 instant written in Asia/Kolkata wall time."""
    return datetime(2027, 1, day, hour, minute, second, tzinfo=KOLKATA)


def iv(start: datetime, end: datetime) -> Interval:
    return Interval(start, end)


TERM_START = k(1)


def lesson(weekday: int, start: str, end: str) -> WeeklyClass:
    def minutes(text: str) -> int:
        hours, mins = text.split(":")
        return int(hours) * 60 + int(mins)

    return WeeklyClass(uuid.uuid4(), weekday, minutes(start), minutes(end))


def semester(
    *classes: WeeklyClass,
    started_at: datetime = TERM_START,
    ended_at: datetime | None = None,
    confirmed: bool = True,
    timezone: str = "Asia/Kolkata",
) -> SemesterFacts:
    return SemesterFacts(
        id=uuid.uuid4(),
        timezone=timezone,
        started_at=started_at,
        ended_at=ended_at,
        revision=3,
        confirmed_revision=3 if confirmed else 2,
        classes=classes,
    )


def statuses(semesters: list[SemesterFacts], window: Interval) -> list[Segment]:
    return person_timeline(person_facts(semesters, (), window), window)


# --- Readiness ------------------------------------------------------------


def test_confirmed_empty_timetable_is_free_and_unconfirmed_is_unknown():
    """AC-07 at person level: 09:00 to 10:00 on a day inside the semester."""
    window = iv(k(11, 9), k(11, 10))
    assert statuses([semester(confirmed=True)], window) == [
        Segment(window, Status.FREE)
    ]
    assert statuses([semester(confirmed=False)], window) == [
        Segment(window, Status.UNKNOWN)
    ]


def test_never_confirmed_semester_is_not_ready():
    never = SemesterFacts(uuid.uuid4(), "Asia/Kolkata", k(1), None, 0, None)
    assert not never.confirmed
    window = iv(k(11, 9), k(11, 10))
    assert statuses([never], window) == [Segment(window, Status.UNKNOWN)]


def test_unconfirmed_classes_are_still_busy():
    """Saved classes are busy evidence whether or not confirmed (074)."""
    window = iv(k(11, 8), k(11, 11))
    result = statuses([semester(lesson(1, "09:00", "10:00"), confirmed=False)], window)
    assert result == [
        Segment(iv(k(11, 8), k(11, 9)), Status.UNKNOWN),
        Segment(iv(k(11, 9), k(11, 10)), Status.BUSY),
        Segment(iv(k(11, 10), k(11, 11)), Status.UNKNOWN),
    ]


def test_confirmed_week_with_a_class():
    window = iv(k(11, 8), k(11, 11))
    result = statuses([semester(lesson(1, "09:00", "10:00"))], window)
    assert result == [
        Segment(iv(k(11, 8), k(11, 9)), Status.FREE),
        Segment(iv(k(11, 9), k(11, 10)), Status.BUSY),
        Segment(iv(k(11, 10), k(11, 11)), Status.FREE),
    ]


# --- Semester boundaries ----------------------------------------------------


def test_coverage_is_exactly_the_semester():
    """AC-08: started 00:00 on 10 January, ended 00:00 on 12 January."""
    ended = semester(started_at=k(10), ended_at=k(12))
    window = iv(k(9, 23), k(12, 1))
    assert statuses([ended], window) == [
        Segment(iv(k(9, 23), k(10)), Status.UNKNOWN),
        Segment(iv(k(10), k(12)), Status.FREE),
        Segment(iv(k(12), k(12, 1)), Status.UNKNOWN),
    ]


def test_classes_apply_only_during_their_semester():
    """A Monday class stops when the semester ends; the next one takes over."""
    old = semester(lesson(1, "09:00", "10:00"), started_at=k(1), ended_at=k(13))
    new = semester(lesson(1, "11:00", "12:00"), started_at=k(13), confirmed=False)
    window = iv(k(11), k(19))
    busy = person_facts([old, new], (), window).busy
    assert busy == (iv(k(11, 9), k(11, 10)), iv(k(18, 11), k(18, 12)))


def test_semester_edges_round_inward_for_coverage_and_outward_for_busy():
    """Started at 09:30:27, during a 09:00 class (decision D3)."""
    started = k(11, 9, 30, 27)
    with_class = semester(lesson(1, "09:00", "10:00"), started_at=started)
    window = iv(k(11, 9), k(11, 11))
    assert statuses([with_class], window) == [
        Segment(iv(k(11, 9), k(11, 9, 30)), Status.UNKNOWN),
        Segment(iv(k(11, 9, 30), k(11, 10)), Status.BUSY),
        Segment(iv(k(11, 10), k(11, 11)), Status.FREE),
    ]
    empty = semester(started_at=started, ended_at=k(11, 10, 15, 5))
    assert statuses([empty], window) == [
        Segment(iv(k(11, 9), k(11, 9, 31)), Status.UNKNOWN),
        Segment(iv(k(11, 9, 31), k(11, 10, 15)), Status.FREE),
        Segment(iv(k(11, 10, 15), k(11, 11)), Status.UNKNOWN),
    ]


def test_active_semester_covers_to_the_end_of_the_window():
    window = iv(k(11), k(25))
    facts = person_facts([semester(started_at=k(1))], (), window)
    assert facts.coverage == (window,)


def test_semester_outside_the_window_contributes_nothing():
    window = iv(k(20), k(21))
    facts = person_facts(
        [semester(lesson(3, "09:00", "10:00"), ended_at=k(5))], (), window
    )
    assert facts.coverage == () and facts.busy == ()


# --- Time zones and occurrences ---------------------------------------------


def test_each_semester_uses_its_own_zone():
    """09:00 to 10:00 in UTC is 14:30 to 15:30 in Asia/Kolkata."""
    window = iv(k(11), k(12))
    facts = person_facts(
        [semester(lesson(1, "09:00", "10:00"), timezone="UTC")], (), window
    )
    assert facts.busy == (
        iv(datetime(2027, 1, 11, 9, tzinfo=UTC), datetime(2027, 1, 11, 10, tzinfo=UTC)),
    )


def test_occurrences_keep_class_identity_and_local_date():
    first, second = lesson(1, "09:00", "10:00"), lesson(3, "14:00", "15:00")
    term = semester(first, second)
    result = class_occurrences([term], iv(k(11), k(18, 12)))
    assert [(o.class_id, o.local_date) for o in result] == [
        (first.id, MONDAY),
        (second.id, date(2027, 1, 13)),
        (first.id, date(2027, 1, 18)),
    ]
    assert all(o.semester_id == term.id for o in result)


def test_class_ending_at_midnight():
    window = iv(k(11), k(12, 1))
    facts = person_facts([semester(lesson(1, "22:00", "24:00"))], (), window)
    assert facts.busy == (iv(k(11, 22), k(12)),)


# --- Input checks -------------------------------------------------------------


@pytest.mark.parametrize(
    ("weekday", "start", "end"),
    [
        (0, 540, 600),
        (8, 540, 600),
        (1, 600, 600),
        (1, 600, 540),
        (1, -1, 60),
        (1, 60, 1441),
    ],
)
def test_invalid_classes_are_refused(weekday, start, end):
    with pytest.raises(ValueError):
        WeeklyClass(uuid.uuid4(), weekday, start, end)


def test_invalid_semesters_are_refused():
    with pytest.raises(ValueError, match="timezone-aware"):
        SemesterFacts(uuid.uuid4(), "Asia/Kolkata", datetime(2027, 1, 1), None, 0, None)
    with pytest.raises(ValueError, match="end before it starts"):
        semester(started_at=k(10), ended_at=k(9))
    with pytest.raises(ValueError, match="unknown time zone"):
        semester(timezone="Mars/Olympus")
