"""Regular timetables: semesters and weekly classes (Task 028b; 071, 072, 074).

Input is plain values copied from `app.semesters` and
`app.timetable_classes`, so this module stays free of the database; the
caller (milestone 13) loads them. `resolver.person_facts` combines what this
module computes with exams, cancellations, holidays and private blocks
(milestone 12) into `PersonFacts` for a window:

* Coverage: a semester whose timetable is confirmed (`confirmed_revision`
  equals `revision`) covers `[started_at, ended_at)`; the active semester
  has no end, so it covers to the end of the window. An unconfirmed
  semester covers nothing (031, 074).
* Busy: every saved class, confirmed or not, during the semester's own
  period (074). Before `started_at` and after `ended_at` its classes do not
  apply.

Every semester that overlaps the window is used, ended ones too, because
their facts were true for the time they covered (plan decision D4).

Semester boundaries come from `clock_timestamp()` and carry seconds.
Coverage edges are rounded inward to whole minutes, so no unconfirmed
second is ever claimed Free, and busy edges outward, so no commitment is
hidden (plan decision D3). Class times are already whole local minutes.
"""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from app.availability.exceptions import Cancellation, ExamPeriodFacts, Holiday
from app.availability.intervals import Interval, require_aware, span
from app.availability.localtime import occurrences, zone

_MINUTE = timedelta(minutes=1)


def floor_minute(value: datetime) -> datetime:
    return value.replace(second=0, microsecond=0)


def ceil_minute(value: datetime) -> datetime:
    floored = floor_minute(value)
    return floored if floored == value else floored + _MINUTE


@dataclass(frozen=True, slots=True)
class WeeklyClass:
    """A class rule: ISO weekday and local minutes, half-open."""

    id: uuid.UUID
    weekday: int
    start_minute: int
    end_minute: int

    def __post_init__(self) -> None:
        # The same rules as the database's CHECK constraints (073): no
        # overnight classes, so an end at or before the start is an error
        # here rather than a range across midnight.
        if not 1 <= self.weekday <= 7:
            raise ValueError("weekday must be between 1 and 7")
        if not 0 <= self.start_minute < self.end_minute <= 24 * 60:
            raise ValueError("a class must start before it ends, within one day")


@dataclass(frozen=True, slots=True)
class SemesterFacts:
    """The availability-relevant columns of one semester and its classes."""

    id: uuid.UUID
    timezone: str
    started_at: datetime
    ended_at: datetime | None
    revision: int
    confirmed_revision: int | None
    classes: tuple[WeeklyClass, ...] = ()
    cancellations: tuple[Cancellation, ...] = ()
    holidays: tuple[Holiday, ...] = ()
    exam_periods: tuple[ExamPeriodFacts, ...] = ()

    def __post_init__(self) -> None:
        require_aware(self.started_at, "started_at")
        if self.ended_at is not None:
            require_aware(self.ended_at, "ended_at")
            if self.ended_at < self.started_at:
                raise ValueError("a semester cannot end before it starts")
        zone(self.timezone)  # refuses an unknown zone early

    @property
    def confirmed(self) -> bool:
        """Ready exactly when the owner confirmed the current revision (074)."""
        return self.confirmed_revision == self.revision


@dataclass(frozen=True, slots=True)
class Occurrence:
    """One class on one local date, as busy time.

    Keeps the class id and local date so milestone 12 can cancel exactly
    this occurrence without touching the weekly rule (decision 015).
    """

    semester_id: uuid.UUID
    class_id: uuid.UUID
    local_date: date
    interval: Interval


def coverage_period(semester: SemesterFacts, window: Interval) -> Interval | None:
    """The semester's own period rounded inward, ignoring readiness.

    Regular coverage is this period when the week is confirmed; a confirmed
    exam timetable covers its exam period only inside it (plan decision D3).
    """
    start = ceil_minute(semester.started_at)
    end = window.end if semester.ended_at is None else floor_minute(semester.ended_at)
    return span(max(start, window.start), min(end, window.end))


def regular_coverage(semester: SemesterFacts, window: Interval) -> Interval | None:
    """Where the regular week is confirmed complete, before exams replace it."""
    return coverage_period(semester, window) if semester.confirmed else None


def busy_period(semester: SemesterFacts, window: Interval) -> Interval | None:
    """The semester's own period rounded outward: where its commitments apply."""
    start = floor_minute(semester.started_at)
    end = window.end if semester.ended_at is None else ceil_minute(semester.ended_at)
    return span(max(start, window.start), min(end, window.end))


def class_occurrences(
    semesters: Iterable[SemesterFacts], window: Interval
) -> list[Occurrence]:
    """Every class occurrence inside window, within its semester's period.

    Cancellations, holidays and exam replacement are not applied here, so an
    owner's own agenda can still show a cancelled class as cancelled; the
    resolver applies them.
    """
    result: list[Occurrence] = []
    for semester in semesters:
        period = busy_period(semester, window)
        if period is None:
            continue
        tz = zone(semester.timezone)
        for item in semester.classes:
            for local_date, interval in occurrences(
                item.start_minute,
                item.end_minute,
                tz,
                period,
                weekday=item.weekday,
                busy=True,
            ):
                result.append(Occurrence(semester.id, item.id, local_date, interval))
    return sorted(result, key=lambda o: (o.interval.start, o.class_id))
