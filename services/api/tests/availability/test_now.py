"""Free-until (Task 028d; PRD NOW-02, AC-20 arithmetic)."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.availability.intervals import Interval
from app.availability.model import PersonFacts, Status
from app.availability.now import (
    FreeUntil,
    FreeUntilReason,
    Observation,
    free_until,
    observe,
)
from app.availability.regular import SemesterFacts, WeeklyClass
from app.availability.resolver import person_facts
from tests.availability.cases import facts, iv, k, minutes

# AC-20: Busy until 10:00, Free until a class at 10:15.
FRIEND = facts(
    [iv(k(11, 8), k(11, 18))], [iv(k(11, 9), k(11, 10)), iv(k(11, 10, 15), k(11, 11))]
)
# The separate fixture: coverage ends at 10:10 instead.
ENDING = facts([iv(k(11, 8), k(11, 10, 10))], [iv(k(11, 9), k(11, 10))])


def test_free_until_the_next_class():
    assert free_until(FRIEND, k(11, 10)) == FreeUntil(
        k(11, 10, 15), FreeUntilReason.BUSY, minutes(15)
    )


def test_no_claim_once_the_class_starts():
    assert free_until(FRIEND, k(11, 10, 15)) is None


def test_no_claim_while_busy():
    assert free_until(FRIEND, k(11, 9, 59)) is None


def test_coverage_boundary_is_not_a_commitment():
    assert free_until(ENDING, k(11, 10)) == FreeUntil(
        k(11, 10, 10), FreeUntilReason.COVERAGE_END, minutes(10)
    )
    assert free_until(ENDING, k(11, 10, 10)) is None  # Unknown: no claim


def test_remaining_counts_from_the_exact_observation_time():
    result = free_until(FRIEND, k(11, 10) + timedelta(seconds=30))
    assert result is not None
    assert result.remaining == timedelta(minutes=14, seconds=30)


def test_weekly_timetable_finds_next_weeks_class_or_reaches_the_horizon():
    """Through the resolver: a Monday-only class is found from Tuesday."""
    tuesday = k(12, 12)
    window = Interval(tuesday, tuesday + timedelta(days=7))
    with_class = SemesterFacts(
        uuid.uuid4(),
        "Asia/Kolkata",
        k(1),
        None,
        1,
        1,
        (WeeklyClass(uuid.uuid4(), 1, 540, 600),),
    )
    assert free_until(person_facts([with_class], (), window), tuesday) == FreeUntil(
        k(18, 9), FreeUntilReason.BUSY, timedelta(days=5, hours=21)
    )
    empty = SemesterFacts(uuid.uuid4(), "Asia/Kolkata", k(1), None, 1, 1)
    assert free_until(person_facts([empty], (), window), tuesday) == FreeUntil(
        window.end, FreeUntilReason.HORIZON, timedelta(days=7)
    )


# --- observe: the next change (Task 031a) -----------------------------------


def test_busy_friend_changes_when_the_class_ends():
    """AC-20: at 09:30 the friend is Busy; Home should look again at 10:00."""
    assert observe(FRIEND, k(11, 9, 30)) == Observation(Status.BUSY, None, k(11, 10))


def test_free_friend_changes_at_free_until():
    result = observe(FRIEND, k(11, 10))
    assert result.status is Status.FREE
    assert result.next_change == k(11, 10, 15)
    assert result.free_until == free_until(FRIEND, k(11, 10))


def test_unknown_friend_changes_when_coverage_starts():
    assert observe(FRIEND, k(11, 7)) == Observation(Status.UNKNOWN, None, k(11, 8))


def test_no_change_within_the_horizon():
    """Unknown for the whole look-ahead: nothing to wake up for."""
    assert observe(FRIEND, k(12, 0)) == Observation(Status.UNKNOWN, None, None)
    always = facts([iv(k(1), k(31))], [])
    result = observe(always, k(11, 10))
    assert result.next_change is None
    assert result.free_until == FreeUntil(
        k(18, 10), FreeUntilReason.HORIZON, timedelta(days=7)
    )


def test_input_checks():
    with pytest.raises(ValueError, match="timezone-aware"):
        free_until(FRIEND, datetime(2027, 1, 11, 10))
    with pytest.raises(ValueError, match="timezone-aware"):
        observe(FRIEND, datetime(2027, 1, 11, 10))
    for horizon in (timedelta(0), timedelta(days=32)):
        with pytest.raises(ValueError, match="horizon"):
            free_until(FRIEND, k(11, 10), horizon)
        with pytest.raises(ValueError, match="horizon"):
            observe(FRIEND, k(11, 10), horizon)


# --- Oracle ------------------------------------------------------------------

BASE = datetime(2027, 1, 11, tzinfo=UTC)
SPAN = 24 * 60


@st.composite
def spans(draw, max_length: int):
    start = draw(st.integers(0, SPAN - 1))
    return start, min(SPAN, start + draw(st.integers(1, max_length)))


@settings(max_examples=300, deadline=None)
@given(
    st.lists(spans(12 * 60), max_size=3),
    st.lists(spans(3 * 60), max_size=4),
    st.integers(0, SPAN - 1),
    st.integers(1, 8 * 60),
)
def test_free_until_matches_a_minute_walk(coverage, busy, at_minute, horizon_minutes):
    def at(m: int) -> datetime:
        return BASE + timedelta(minutes=m)

    person = PersonFacts.of(
        [Interval(at(s), at(e)) for s, e in coverage],
        [Interval(at(s), at(e)) for s, e in busy],
    )
    result = free_until(person, at(at_minute), timedelta(minutes=horizon_minutes))

    def state(m: int) -> str:
        if any(s <= m < e for s, e in busy):
            return "busy"
        return "free" if any(s <= m < e for s, e in coverage) else "unknown"

    if state(at_minute) != "free":
        assert result is None
        return
    end, limit = at_minute, at_minute + horizon_minutes
    while end < limit and state(end) == "free":
        end += 1
    expected_reason = (
        FreeUntilReason.HORIZON
        if end == limit
        else FreeUntilReason.BUSY
        if state(end) == "busy"
        else FreeUntilReason.COVERAGE_END
    )
    assert result == FreeUntil(
        at(end), expected_reason, timedelta(minutes=end - at_minute)
    )


@settings(max_examples=300, deadline=None)
@given(
    st.lists(spans(12 * 60), max_size=3),
    st.lists(spans(3 * 60), max_size=4),
    st.integers(0, SPAN - 1),
    st.integers(1, 8 * 60),
)
def test_next_change_matches_a_minute_walk(coverage, busy, at_minute, horizon_minutes):
    def at(m: int) -> datetime:
        return BASE + timedelta(minutes=m)

    person = PersonFacts.of(
        [Interval(at(s), at(e)) for s, e in coverage],
        [Interval(at(s), at(e)) for s, e in busy],
    )
    result = observe(person, at(at_minute), timedelta(minutes=horizon_minutes))

    def state(m: int) -> Status:
        if any(s <= m < e for s, e in busy):
            return Status.BUSY
        return Status.FREE if any(s <= m < e for s, e in coverage) else Status.UNKNOWN

    assert result.status is state(at_minute)
    end, limit = at_minute, at_minute + horizon_minutes
    while end < limit and state(end) is result.status:
        end += 1
    assert result.next_change == (None if end == limit else at(end))
    assert (result.free_until is None) == (result.status is not Status.FREE)
