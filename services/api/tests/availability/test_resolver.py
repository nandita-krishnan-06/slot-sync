"""The authoritative resolver with milestone 12 facts (Task 029a).

Exams replace regular classes, cancellations and holidays remove single
occurrences, and private blocks are always Busy. The acceptance cases
(AC-09, AC-10, AC-11, AC-29) live in `cases.py`; this file covers the rules
one at a time and checks everything together against a minute-by-minute
oracle.
"""

import dataclasses
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.availability.exceptions import (
    BusyBlockFacts,
    Cancellation,
    ExamFacts,
    ExamPeriodFacts,
    Holiday,
)
from app.availability.intervals import Interval
from app.availability.model import PersonFacts, Status
from app.availability.now import FreeUntil, FreeUntilReason, free_until
from app.availability.regular import SemesterFacts, WeeklyClass
from app.availability.resolver import exam_period_span, person_facts
from app.availability.timeline import person_timeline
from tests.availability.cases import (
    MONDAY,
    block,
    exam,
    exam_period,
    iv,
    k,
    term,
    weekly,
)

TUESDAY = date(2027, 1, 12)
WHOLE_MONDAY = ((MONDAY, "00:00"), (MONDAY, "24:00"))


def statuses(facts: PersonFacts, window: Interval) -> list[tuple[Interval, Status]]:
    return [(s.interval, s.status) for s in person_timeline(facts, window)]


# --- Cancellations and holidays ---------------------------------------------


def test_cancellation_removes_only_that_occurrence():
    lecture = weekly(1, "09:00", "10:00")
    semester = term(lecture, cancellations=(Cancellation(lecture.id, MONDAY),))
    window = iv(k(11), k(19))
    assert person_facts([semester], (), window).busy == (iv(k(18, 9), k(18, 10)),)


def test_cancellation_of_another_class_changes_nothing():
    lecture = weekly(1, "09:00", "10:00")
    other = uuid.uuid4()
    semester = term(lecture, cancellations=(Cancellation(other, MONDAY),))
    window = iv(k(11), k(12))
    assert person_facts([semester], (), window).busy == (iv(k(11, 9), k(11, 10)),)


def test_cancelled_class_is_unknown_when_the_week_is_unconfirmed():
    lecture = weekly(1, "09:00", "10:00")
    semester = term(
        lecture, confirmed=False, cancellations=(Cancellation(lecture.id, MONDAY),)
    )
    window = iv(k(11, 9), k(11, 10))
    assert statuses(person_facts([semester], (), window), window) == [
        (window, Status.UNKNOWN)
    ]


def test_holiday_removes_every_class_on_its_dates_and_keeps_coverage():
    semester = term(
        weekly(1, "09:00", "10:00"),
        weekly(2, "09:00", "10:00"),
        weekly(3, "09:00", "10:00"),
        holidays=(Holiday(MONDAY, TUESDAY),),
    )
    window = iv(k(11), k(14))
    facts = person_facts([semester], (), window)
    assert facts.busy == (iv(k(13, 9), k(13, 10)),)
    assert facts.coverage == (window,)


def test_overlapping_holidays_simply_join():
    semester = term(
        weekly(1, "09:00", "10:00"),
        weekly(2, "09:00", "10:00"),
        holidays=(Holiday(MONDAY, MONDAY), Holiday(MONDAY, TUESDAY)),
    )
    assert person_facts([semester], (), iv(k(11), k(13))).busy == ()


def test_holiday_keeps_exams_and_blocks():
    period = exam_period(*WHOLE_MONDAY, exam(MONDAY, "09:00", "10:00"), confirmed=True)
    semester = term(holidays=(Holiday(MONDAY, MONDAY),), exam_periods=(period,))
    window = iv(k(11), k(12))
    facts = person_facts([semester], [block(k(11, 15), k(11, 16))], window)
    assert facts.busy == (iv(k(11, 9), k(11, 10)), iv(k(11, 15), k(11, 16)))


# --- Exams -------------------------------------------------------------------


def test_exam_period_replaces_classes_to_the_minute():
    """A 10:30 to 11:30 class keeps 10:30 to 11:00 when exams start at 11:00."""
    period = exam_period((MONDAY, "11:00"), (MONDAY, "24:00"), confirmed=True)
    semester = term(weekly(1, "10:30", "11:30"), exam_periods=(period,))
    window = iv(k(11), k(12))
    facts = person_facts([semester], (), window)
    assert facts.busy == (iv(k(11, 10, 30), k(11, 11)),)
    assert facts.coverage == (window,)


def test_unconfirmed_exams_are_unknown_but_their_exams_are_busy():
    period = exam_period(*WHOLE_MONDAY, exam(MONDAY, "09:00", "12:00"), confirmed=False)
    semester = term(weekly(1, "14:00", "15:00"), exam_periods=(period,))
    window = iv(k(11), k(12, 1))
    assert statuses(person_facts([semester], (), window), window) == [
        (iv(k(11), k(11, 9)), Status.UNKNOWN),
        (iv(k(11, 9), k(11, 12)), Status.BUSY),
        (iv(k(11, 12), k(12)), Status.UNKNOWN),
        (iv(k(12), k(12, 1)), Status.FREE),
    ]


def test_exam_readiness_is_independent_of_the_regular_week():
    period = exam_period(*WHOLE_MONDAY, confirmed=True)
    semester = term(confirmed=False, exam_periods=(period,))
    window = iv(k(10, 23), k(12, 1))
    assert person_facts([semester], (), window).coverage == (iv(k(11), k(12)),)


def test_exam_period_stays_inside_its_semester():
    period = exam_period(
        (MONDAY, "00:00"),
        (date(2027, 1, 20), "24:00"),
        exam(date(2027, 1, 13), "09:00", "10:00"),
        confirmed=True,
    )
    semester = term(ended_at=k(12, 12), exam_periods=(period,))
    window = iv(k(10), k(21))
    facts = person_facts([semester], (), window)
    assert facts.coverage == (iv(k(10), k(12, 12)),)
    assert facts.busy == ()  # the exam falls after the semester ended


def test_several_exam_periods_each_keep_their_own_readiness():
    mid = exam_period(*WHOLE_MONDAY, confirmed=True)
    end = exam_period((TUESDAY, "00:00"), (TUESDAY, "24:00"), confirmed=False)
    semester = term(
        weekly(3, "09:00", "10:00"), confirmed=False, exam_periods=(mid, end)
    )
    window = iv(k(11), k(14))
    facts = person_facts([semester], (), window)
    assert facts.coverage == (iv(k(11), k(12)),)
    assert facts.busy == (iv(k(13, 9), k(13, 10)),)


def test_exam_period_across_a_spring_forward_gap():
    """New York skips 02:00 to 03:00 on 14 March 2027.

    A period starting at the skipped 02:30 starts at 03:30 EDT (decision
    072); an exam starting at 02:30 takes its earliest reading, 01:30 EST
    expressed as 06:30 UTC, so no exam time is hidden (decision 083).
    """
    day = date(2027, 3, 14)
    period = exam_period(
        (day, "02:30"), (day, "24:00"), exam(day, "02:30", "04:00"), confirmed=True
    )
    semester = SemesterFacts(
        uuid.uuid4(),
        "America/New_York",
        datetime(2027, 1, 1, tzinfo=UTC),
        None,
        1,
        1,
        exam_periods=(period,),
    )
    span = exam_period_span(period, "America/New_York")
    assert span is not None
    assert span.start == datetime(2027, 3, 14, 7, 30, tzinfo=UTC)
    window = Interval(
        datetime(2027, 3, 14, 5, tzinfo=UTC), datetime(2027, 3, 14, 10, tzinfo=UTC)
    )
    facts = person_facts([semester], (), window)
    assert facts.busy == (
        Interval(
            datetime(2027, 3, 14, 6, 30, tzinfo=UTC),
            datetime(2027, 3, 14, 8, tzinfo=UTC),
        ),
    )


# --- Private busy blocks ------------------------------------------------------


def test_blocks_are_busy_outside_every_semester():
    window = iv(k(11), k(12))
    facts = person_facts([], [block(k(11, 9), k(11, 10))], window)
    assert facts == PersonFacts.of([], [iv(k(11, 9), k(11, 10))])


def test_block_edges_round_outward_to_whole_minutes():
    start = k(11, 9) + timedelta(seconds=20)
    end = k(11, 10) + timedelta(seconds=1)
    facts = person_facts([], [BusyBlockFacts(start, end)], iv(k(11), k(12)))
    assert facts.busy == (iv(k(11, 9), k(11, 10, 1)),)


def test_blocks_apply_during_exams_and_are_clipped_to_the_window():
    period = exam_period(*WHOLE_MONDAY, confirmed=True)
    semester = term(exam_periods=(period,))
    window = iv(k(11, 12), k(11, 18))
    facts = person_facts([semester], [block(k(11, 10), k(11, 13))], window)
    assert facts.busy == (iv(k(11, 12), k(11, 13)),)


def test_the_engine_never_receives_block_details():
    """AC-11 at engine level: blocks and results carry times only (D10)."""
    assert [f.name for f in dataclasses.fields(BusyBlockFacts)] == ["start", "end"]
    assert [f.name for f in dataclasses.fields(PersonFacts)] == ["coverage", "busy"]


# --- Home uses the same facts (AC-09, NOW-01) --------------------------------


def test_free_until_follows_exam_rules():
    lecture = weekly(1, "11:00", "12:00")
    private = [block(k(11, 12), k(11, 12, 30))]
    window = iv(k(11, 10), k(11, 13))

    def facts(period: ExamPeriodFacts) -> PersonFacts:
        semester = term(lecture, ended_at=k(11, 13), exam_periods=(period,))
        return person_facts([semester], private, window)

    exams_from_11 = ((MONDAY, "11:00"), (date(2027, 1, 15), "24:00"))
    unconfirmed = facts(exam_period(*exams_from_11, confirmed=False))
    assert free_until(unconfirmed, k(11, 10)) == FreeUntil(
        k(11, 11), FreeUntilReason.COVERAGE_END, timedelta(hours=1)
    )
    assert free_until(unconfirmed, k(11, 11, 15)) is None

    confirmed = facts(
        exam_period(*exams_from_11, exam(MONDAY, "11:30", "12:00"), confirmed=True)
    )
    assert free_until(confirmed, k(11, 10)) == FreeUntil(
        k(11, 11, 30), FreeUntilReason.BUSY, timedelta(minutes=90)
    )


# --- Validation ------------------------------------------------------------


@pytest.mark.parametrize(
    ("start", "end"),
    [
        ((MONDAY, 600), (MONDAY, 600)),
        ((TUESDAY, 0), (MONDAY, 1440)),
        ((MONDAY, 1440), (TUESDAY, 60)),
    ],
)
def test_invalid_exam_periods_are_refused(start, end):
    with pytest.raises(ValueError):
        ExamPeriodFacts(uuid.uuid4(), start[0], start[1], end[0], end[1], 1, None)


@pytest.mark.parametrize(
    ("start", "end"), [(600, 600), (700, 600), (-1, 60), (0, 1441)]
)
def test_invalid_exams_are_refused(start, end):
    with pytest.raises(ValueError):
        ExamFacts(uuid.uuid4(), MONDAY, start, end)


def test_invalid_holidays_and_blocks_are_refused():
    with pytest.raises(ValueError):
        Holiday(TUESDAY, MONDAY)
    with pytest.raises(ValueError):
        BusyBlockFacts(k(11, 10), k(11, 10))
    with pytest.raises(ValueError):
        BusyBlockFacts(datetime(2027, 1, 11, 9), datetime(2027, 1, 11, 10))


# --- Oracle ------------------------------------------------------------------

BASE = datetime(2027, 1, 11, tzinfo=UTC)  # a Monday
DAYS = 4
SPAN = DAYS * 1440


def at(m: int) -> datetime:
    return BASE + timedelta(minutes=m)


def day_of(index: int) -> date:
    return MONDAY + timedelta(days=index)


@st.composite
def minute_span(draw, max_length: int) -> tuple[int, int]:
    start = draw(st.integers(0, SPAN - 1))
    return start, start + draw(st.integers(1, max_length))


@st.composite
def in_day(draw) -> tuple[int, int, int]:
    """(day index, start minute, end minute) within one day."""
    start = draw(st.integers(0, 1439))
    return (
        draw(st.integers(0, DAYS - 1)),
        start,
        min(1440, start + draw(st.integers(1, 240))),
    )


@st.composite
def schedule(draw):
    started = draw(st.integers(0, SPAN // 2))
    ended = draw(st.one_of(st.none(), st.integers(started, SPAN + 600)))
    classes = draw(st.lists(in_day(), max_size=4))
    cancelled = draw(
        st.lists(st.tuples(st.integers(0, 3), st.integers(0, DAYS - 1)), max_size=3)
    )
    holidays = draw(
        st.lists(st.tuples(st.integers(0, DAYS - 1), st.integers(0, 2)), max_size=2)
    )
    periods = draw(
        st.lists(
            st.tuples(minute_span(3000), st.booleans(), st.lists(in_day(), max_size=3)),
            max_size=2,
        )
    )
    blocks = draw(st.lists(minute_span(600), max_size=3))
    return (
        started,
        ended,
        draw(st.booleans()),
        classes,
        cancelled,
        holidays,
        periods,
        blocks,
    )


def build(spec) -> tuple[SemesterFacts, list[BusyBlockFacts]]:
    started, ended, confirmed, classes, cancelled, holidays, periods, blocks = spec
    weekly_classes = tuple(
        WeeklyClass(uuid.uuid4(), day + 1, start, end) for day, start, end in classes
    )
    cancellations = tuple(
        Cancellation(weekly_classes[i].id, day_of(day))
        for i, day in cancelled
        if i < len(weekly_classes)
    )

    def local(m: int) -> tuple[date, int]:
        day, minute = divmod(m, 1440)
        return day_of(day), minute

    exam_periods = tuple(
        ExamPeriodFacts(
            uuid.uuid4(),
            *local(start),
            *local(end),
            revision=1,
            confirmed_revision=1 if ok else 0,
            exams=tuple(ExamFacts(uuid.uuid4(), day_of(d), s, e) for d, s, e in exams),
        )
        for (start, end), ok, exams in periods
    )
    semester = SemesterFacts(
        uuid.uuid4(),
        "UTC",
        at(started),
        None if ended is None else at(ended),
        1,
        1 if confirmed else 0,
        weekly_classes,
        cancellations,
        tuple(Holiday(day_of(d), day_of(d + n)) for d, n in holidays),
        exam_periods,
    )
    return semester, [BusyBlockFacts(at(s), at(e)) for s, e in blocks]


def oracle(spec, m: int) -> Status:
    started, ended, confirmed, classes, cancelled, holidays, periods, blocks = spec
    day, minute = divmod(m, 1440)
    in_semester = started <= m and (ended is None or m < ended)
    in_exams = any(s <= m < e for (s, e), _, _ in periods)
    off = {(i, d) for i, d in cancelled}
    holiday = any(d <= day <= d + n for d, n in holidays)
    class_busy = (
        in_semester
        and not in_exams
        and not holiday
        and any(
            d == day and s <= minute < e and (i, day) not in off
            for i, (d, s, e) in enumerate(classes)
        )
    )
    exam_busy = in_semester and any(
        d == day and s <= minute < e for _, _, exams in periods for d, s, e in exams
    )
    block_busy = any(s <= m < e for s, e in blocks)
    covered = in_semester and (
        (confirmed and not in_exams)
        or any(ok and s <= m < e for (s, e), ok, _ in periods)
    )
    if class_busy or exam_busy or block_busy:
        return Status.BUSY
    return Status.FREE if covered else Status.UNKNOWN


@settings(max_examples=300, deadline=None)
@given(schedule())
def test_resolver_matches_a_minute_by_minute_oracle(spec):
    semester, blocks = build(spec)
    window = Interval(at(0), at(SPAN))
    timeline = person_timeline(person_facts([semester], blocks, window), window)
    actual: list[Status] = []
    for segment in timeline:
        length = int(segment.interval.duration / timedelta(minutes=1))
        actual.extend([segment.status] * length)
    assert actual == [oracle(spec, m) for m in range(SPAN)]
