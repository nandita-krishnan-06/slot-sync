"""The authoritative resolver: one person's schedule facts (Task 029a).

`person_facts` is the single entry point that milestone 13 (common search)
and milestone 14 (Free Right Now) call, so both always apply the same rules
(decision 033). It combines, for one window:

1. Each semester's period, `[started_at, ended_at)` (071).
2. Its exam periods, turned into instants in the semester's zone and kept
   inside the semester. Call their union X.
3. Regular class occurrences, minus any cancelled `(class id, local date)`
   and any on a holiday date, then minus X: an exam period replaces regular
   classes to the minute, confirmed or not (plan decision D4, AC-09).
4. Regular coverage, when the week is confirmed, minus X.
5. Coverage of each exam period whose exam timetable is confirmed.
6. Every saved exam, as busy time, confirmed or not (045).
7. Every private busy block, as busy time, anywhere.

Cancellations and holidays never touch coverage, so a cancelled class on a
confirmed week becomes Free and on an unconfirmed week becomes Unknown
(plan decisions D7, D8; decision 046). Holidays remove regular classes
only, never exams or blocks.

The output is `PersonFacts`: coverage and busy intervals with no subjects,
labels or sources. A private block's details cannot leak through the
engine because they never enter it (plan decision D10).
"""

from collections.abc import Iterable
from datetime import date, timedelta

from app.availability.exceptions import BusyBlockFacts, ExamPeriodFacts
from app.availability.intervals import Interval, clip, normalise, span, subtract
from app.availability.localtime import wall_to_instant, zone
from app.availability.model import PersonFacts
from app.availability.regular import (
    SemesterFacts,
    busy_period,
    ceil_minute,
    class_occurrences,
    coverage_period,
    floor_minute,
    regular_coverage,
)


def exam_period_span(period: ExamPeriodFacts, timezone: str) -> Interval | None:
    """The period's instants (decision 072 for skipped or repeated times).

    None if daylight saving makes a very short period empty.
    """
    tz = zone(timezone)
    start = wall_to_instant(period.start_date, period.start_minute, tz)
    end = wall_to_instant(period.end_date, period.end_minute, tz)
    return span(start, end)


def _exam_busy(period: ExamPeriodFacts, timezone: str) -> list[Interval]:
    tz = zone(timezone)
    result = []
    for exam in period.exams:
        # A start at a skipped time takes its earliest reading, as classes do
        # (decision 083), so busy time is never hidden.
        start = wall_to_instant(exam.local_date, exam.start_minute, tz, earliest=True)
        end = wall_to_instant(exam.local_date, exam.end_minute, tz)
        if (piece := span(start, end)) is not None:
            result.append(piece)
    return result


def _holiday_dates(semester: SemesterFacts) -> set[date]:
    """Every holiday date, at most 50 holidays of 60 days each (029b)."""
    return {
        h.first_day + timedelta(days=n)
        for h in semester.holidays
        for n in range((h.last_day - h.first_day).days + 1)
    }


def _semester(
    semester: SemesterFacts, window: Interval
) -> tuple[list[Interval], list[Interval]]:
    """(coverage, busy) contributed by one semester inside window."""
    commitments = busy_period(semester, window)
    if commitments is None:
        return [], []
    own_period = coverage_period(semester, window)

    exam_spans = [
        (period, piece)
        for period in semester.exam_periods
        if (piece := exam_period_span(period, semester.timezone)) is not None
    ]
    replaced = normalise(piece for _, piece in exam_spans)

    occurrences = class_occurrences([semester], window)
    if semester.cancellations or semester.holidays:
        # Dates first: most occurrences fall on a day with no change at all,
        # so the (class, date) lookup runs only where it can matter.
        cancelled = {(c.class_id, c.local_date) for c in semester.cancellations}
        changed_days = {date for _, date in cancelled}
        off_days = _holiday_dates(semester)
        occurrences = [
            o
            for o in occurrences
            if o.local_date not in off_days
            and (
                o.local_date not in changed_days
                or (o.class_id, o.local_date) not in cancelled
            )
        ]
    busy = [o.interval for o in occurrences]
    # The common case has no exams: skip the set operations entirely, which
    # keeps the benchmark's heavy case where milestone 11 left it.
    if replaced:
        busy = subtract(busy, replaced)
        for period, _ in exam_spans:
            busy += clip(_exam_busy(period, semester.timezone), commitments)

    regular = regular_coverage(semester, window)
    coverage = [] if regular is None else [regular]
    if replaced:
        coverage = subtract(coverage, replaced)
    if own_period is not None:
        for period, piece in exam_spans:
            if period.confirmed:
                coverage += clip([piece], own_period)
    return coverage, busy


def _block(block: BusyBlockFacts) -> Interval:
    # Busy edges round outward to whole minutes (Task 028 decision D3).
    return Interval(floor_minute(block.start), ceil_minute(block.end))


def person_facts(
    semesters: Iterable[SemesterFacts],
    busy_blocks: Iterable[BusyBlockFacts],
    window: Interval,
) -> PersonFacts:
    """Confirmed coverage and busy time for one person inside window."""
    coverage: list[Interval] = []
    busy: list[Interval] = []
    for semester in semesters:
        semester_coverage, semester_busy = _semester(semester, window)
        coverage += semester_coverage
        busy += semester_busy
    # Semester facts already lie inside window; only blocks need clipping.
    busy += clip((_block(b) for b in busy_blocks), window)
    return PersonFacts.of(coverage, busy)
