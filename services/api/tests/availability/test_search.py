"""Common windows and explanations (Task 028c).

Three layers: the PRD acceptance cases (cases.py), hand-written edge cases,
and a Hypothesis oracle that recomputes every answer minute by minute.
"""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.availability.intervals import Interval
from app.availability.model import PersonFacts, Status
from app.availability.search import (
    MAX_PARTICIPANTS,
    Outcome,
    SearchRequest,
    TimeFilter,
    common_timeline,
    find_windows,
)
from tests.availability.cases import CASES, Case, facts, iv, k, minutes

# --- Acceptance cases --------------------------------------------------------


@pytest.mark.parametrize("case", CASES, ids=lambda case: case.id)
def test_acceptance_case(case: Case):
    result = find_windows(case.people, case.request)
    assert result.windows == case.windows
    assert result.outcome == case.outcome
    assert result.unknown_present == case.unknown_present
    assert result.unknown_participants == case.unknown_participants


def test_ac17_unknown_span_is_the_hour_between():
    case = next(c for c in CASES if c.id == "AC-17")
    result = find_windows(case.people, case.request)
    assert result.unknown_spans == (iv(k(11, 11), k(11, 12)),)


def test_no_unknown_spans_without_uncertainty():
    case = next(c for c in CASES if c.outcome is Outcome.WINDOWS)
    assert find_windows(case.people, case.request).unknown_spans == ()


def test_ac13_window_reads_as_0130_in_kolkata():
    """The underlying window is in UTC; display conversion does not move it."""
    case = next(c for c in CASES if c.id == "AC-13")
    (window,) = find_windows(case.people, case.request).windows
    assert window.start == datetime(2027, 1, 10, 20, tzinfo=UTC)
    assert window.start.astimezone(k(1).tzinfo).strftime("%d %H:%M") == "11 01:30"


# --- Edge cases ----------------------------------------------------------------


def test_free_weekend_is_one_long_window():
    """Never split at midnight: two free days are one 48-hour window (D7)."""
    window = iv(k(16), k(18))
    result = find_windows(
        {"a": facts([window]), "b": facts([window])}, SearchRequest(window, minutes(30))
    )
    assert result.windows == (window,)


def test_filter_splits_windows_at_its_edges_each_day():
    window = iv(k(11), k(13))
    evenings = TimeFilter("Asia/Kolkata", ((18 * 60, 21 * 60),))
    result = find_windows(
        {"a": facts([window])}, SearchRequest(window, minutes(60), evenings)
    )
    assert result.windows == (iv(k(11, 18), k(11, 21)), iv(k(12, 18), k(12, 21)))


def test_filter_in_another_zone_uses_that_zones_hours():
    """A 09:00 to 10:00 filter in UTC is 14:30 to 15:30 in Asia/Kolkata."""
    window = iv(k(11), k(12))
    utc_morning = TimeFilter("UTC", ((9 * 60, 10 * 60),))
    result = find_windows(
        {"a": facts([window])}, SearchRequest(window, minutes(60), utc_morning)
    )
    assert result.windows == (iv(k(11, 14, 30), k(11, 15, 30)),)


def test_filter_on_a_daylight_saving_night():
    """A 00:00 to 04:00 filter in New York is 3 real hours on spring-forward night."""
    window = Interval(
        datetime(2026, 3, 8, 0, tzinfo=UTC), datetime(2026, 3, 9, 0, tzinfo=UTC)
    )
    night = TimeFilter("America/New_York", ((0, 4 * 60),))
    result = find_windows(
        {"a": facts([window])}, SearchRequest(window, minutes(60), night)
    )
    assert result.windows == (
        Interval(
            datetime(2026, 3, 8, 5, tzinfo=UTC), datetime(2026, 3, 8, 8, tzinfo=UTC)
        ),
    )


def test_selected_person_with_no_facts_blocks_every_window():
    """Nobody is dropped: one Unknown person means no confirmed window (AC-15)."""
    window = iv(k(11, 9), k(11, 17))
    result = find_windows(
        {"a": facts([window]), "new": facts()}, SearchRequest(window, minutes(30))
    )
    assert result.windows == ()
    assert result.outcome == Outcome.INSUFFICIENT_INFORMATION
    assert result.unknown_participants == frozenset({"new"})


def test_short_unknown_gap_is_not_reported():
    """Unknown time that could never host a window stays silent (045, D8)."""
    window = iv(k(11, 9), k(11, 12))
    a = facts(
        [iv(k(11, 9), k(11, 10)), iv(k(11, 10, 10), k(11, 12))],
        [iv(k(11, 10, 10), k(11, 10, 30))],
    )
    result = find_windows({"a": a}, SearchRequest(window, minutes(60)))
    # 10:00 to 10:10 is Unknown right after an hour of Free time, so the
    # stretch 09:00 to 10:10 could hold a longer window: it is reported.
    assert result.outcome == Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE
    b = facts(
        [iv(k(11, 9), k(11, 10)), iv(k(11, 10, 10), k(11, 12))],
        [iv(k(11, 9, 30), k(11, 10)), iv(k(11, 10, 10), k(11, 10, 30))],
    )
    result = find_windows({"b": b}, SearchRequest(window, minutes(60)))
    # Now the Unknown 10 minutes are boxed in by Busy time on both sides.
    assert result.windows == (iv(k(11, 10, 30), k(11, 12)),)
    assert result.outcome == Outcome.WINDOWS
    assert result.unknown_present


def test_common_timeline_names_who_is_unknown():
    window = iv(k(11, 9), k(11, 11))
    people = {
        "a": facts([iv(k(11, 9), k(11, 10))]),
        "b": facts([window], [iv(k(11, 10, 30), k(11, 11))]),
    }
    assert [
        (p.interval, p.status, p.unknown) for p in common_timeline(people, window)
    ] == [
        (iv(k(11, 9), k(11, 10)), Status.FREE, frozenset()),
        (iv(k(11, 10), k(11, 10, 30)), Status.UNKNOWN, frozenset({"a"})),
        (iv(k(11, 10, 30), k(11, 11)), Status.BUSY, frozenset()),
    ]


def test_someone_who_becomes_known_leaves_the_unknown_list():
    """Found by the oracle while testing the tests: A is Unknown only at first."""
    window = iv(k(11, 9), k(11, 12))
    people = {
        "a": facts([iv(k(11, 9, 30), k(11, 12))]),
        "b": facts([iv(k(11, 9), k(11, 10))]),
    }
    pieces = common_timeline(people, window)
    assert [(p.interval, p.unknown) for p in pieces] == [
        (iv(k(11, 9), k(11, 9, 30)), frozenset({"a"})),
        (iv(k(11, 9, 30), k(11, 10)), frozenset()),
        (iv(k(11, 10), k(11, 12)), frozenset({"b"})),
    ]


# --- Input checks ----------------------------------------------------------------


def test_empty_selection_is_refused():
    window = iv(k(11, 9), k(11, 10))
    with pytest.raises(ValueError, match="at least one person"):
        find_windows({}, SearchRequest(window, minutes(30)))


def test_too_many_people_are_refused():
    window = iv(k(11, 9), k(11, 10))
    people = {uuid.uuid4(): facts() for _ in range(MAX_PARTICIPANTS + 1)}
    with pytest.raises(ValueError, match="at most"):
        find_windows(people, SearchRequest(window, minutes(30)))


@pytest.mark.parametrize("minimum", [timedelta(0), timedelta(minutes=-5)])
def test_minimum_must_be_positive(minimum):
    with pytest.raises(ValueError, match="positive"):
        SearchRequest(iv(k(11, 9), k(11, 10)), minimum)


def test_search_longer_than_92_days_is_refused():
    start = k(1)
    with pytest.raises(ValueError, match="92 days"):
        SearchRequest(Interval(start, start + timedelta(days=93)), minutes(30))


@pytest.mark.parametrize(
    ("zone_name", "ranges"),
    [("Asia/Kolkata", ()), ("Mars/Olympus", ((540, 600),)), ("UTC", ((600, 600),))],
)
def test_invalid_filters_are_refused(zone_name, ranges):
    with pytest.raises(ValueError):
        TimeFilter(zone_name, ranges)


# --- Oracle: the same answers, minute by minute -------------------------------

BASE = datetime(2027, 1, 11, tzinfo=UTC)
SPAN = 36 * 60  # minutes the generated schedules cover


def at(m: int) -> datetime:
    return BASE + timedelta(minutes=m)


@st.composite
def minute_interval(draw, max_length: int = 10 * 60) -> tuple[int, int]:
    start = draw(st.integers(0, SPAN - 1))
    return start, min(SPAN, start + draw(st.integers(1, max_length)))


@st.composite
def person(draw) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    coverage = draw(st.lists(minute_interval(16 * 60), max_size=3))
    busy = draw(st.lists(minute_interval(3 * 60), max_size=5))
    return coverage, busy


@st.composite
def daily_range(draw) -> tuple[int, int]:
    start = draw(st.integers(0, 1439))
    end = draw(st.integers(0, 1440).filter(lambda e: e != start))
    return start, end


def runs(flags: list[bool]) -> list[tuple[int, int]]:
    """Maximal [start, end) index runs where flags is true."""
    result, start = [], None
    for i, flag in enumerate([*flags, False]):
        if flag and start is None:
            start = i
        elif not flag and start is not None:
            result.append((start, i))
            start = None
    return result


@settings(max_examples=500, deadline=None)
@given(
    st.lists(person(), min_size=1, max_size=3),
    minute_interval(SPAN),
    st.integers(1, 5 * 60),
    st.one_of(st.none(), st.lists(daily_range(), min_size=1, max_size=2)),
)
def test_engine_matches_a_minute_by_minute_oracle(
    people_spec, window_spec, minimum, ranges
):
    people = {
        f"p{n}": PersonFacts.of(
            [Interval(at(s), at(e)) for s, e in cov],
            [Interval(at(s), at(e)) for s, e in busy],
        )
        for n, (cov, busy) in enumerate(people_spec)
    }
    window = Interval(at(window_spec[0]), at(window_spec[1]))
    time_filter = None if ranges is None else TimeFilter("UTC", tuple(ranges))
    result = find_windows(
        people, SearchRequest(window, timedelta(minutes=minimum), time_filter)
    )

    # Recompute with nothing but the definitions.
    def inside(m: int, spans: list[tuple[int, int]]) -> bool:
        return any(s <= m < e for s, e in spans)

    def allowed(m: int) -> bool:
        if ranges is None:
            return True
        of_day = m % 1440
        return any(
            (s <= of_day < e) if e > s else (of_day >= s or of_day < e)
            for s, e in ranges
        )

    minutes_ = list(range(window_spec[0], window_spec[1]))
    status, unknown_people = [], []
    for m in minutes_:
        busy = [n for n, (_, b) in enumerate(people_spec) if inside(m, b)]
        free = [
            n
            for n, (c, b) in enumerate(people_spec)
            if inside(m, c) and not inside(m, b)
        ]
        if busy:
            status.append(Status.BUSY)
        elif len(free) == len(people_spec):
            status.append(Status.FREE)
        else:
            status.append(Status.UNKNOWN)
        unknown_people.append(
            {
                f"p{n}"
                for n in range(len(people_spec))
                if n not in busy and n not in free
            }
        )
    ok = [allowed(m) for m in minutes_]

    expected_windows = tuple(
        Interval(at(minutes_[s]), at(minutes_[s] + (e - s)))
        for s, e in runs(
            [st_ is Status.FREE and a for st_, a in zip(status, ok, strict=True)]
        )
        if e - s >= minimum
    )
    long_runs = [
        (s, e)
        for s, e in runs(
            [st_ is not Status.BUSY and a for st_, a in zip(status, ok, strict=True)]
        )
        if e - s >= minimum
    ]
    uncertain_minutes = [
        i for s, e in long_runs for i in range(s, e) if status[i] is Status.UNKNOWN
    ]
    expected_people = set().union(*(unknown_people[i] for i in uncertain_minutes))
    if expected_windows:
        expected_outcome = (
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE
            if uncertain_minutes
            else Outcome.WINDOWS
        )
    elif uncertain_minutes:
        expected_outcome = Outcome.INSUFFICIENT_INFORMATION
    else:
        expected_outcome = Outcome.NO_MATCH

    assert result.windows == expected_windows
    assert result.outcome == expected_outcome
    assert result.unknown_participants == expected_people
    # The unnamed Unknown spans cover exactly the uncertain minutes.
    span_minutes = {
        m
        for span in result.unknown_spans
        for m in range(
            int((span.start - BASE).total_seconds()) // 60,
            int((span.end - BASE).total_seconds()) // 60,
        )
    }
    assert span_minutes == {minutes_[i] for i in uncertain_minutes}
    assert result.unknown_present == any(
        s is Status.UNKNOWN and a for s, a in zip(status, ok, strict=True)
    )
