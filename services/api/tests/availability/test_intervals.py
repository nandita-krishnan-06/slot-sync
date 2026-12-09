"""Half-open interval algebra (Task 028a).

Table tests pin the cases a person would check by hand; Hypothesis then
compares each operation with its definition, minute by minute, on random
inputs, and shrinks any failure to the smallest example.
"""

from datetime import UTC, datetime, timedelta, timezone
from itertools import pairwise

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.availability.intervals import (
    Interval,
    clip,
    intersect,
    normalise,
    span,
    subtract,
    total,
    union,
)

BASE = datetime(2027, 1, 11, tzinfo=UTC)


def at(hhmm: str) -> datetime:
    hours, minutes = hhmm.split(":")
    return BASE + timedelta(hours=int(hours), minutes=int(minutes))


def iv(start: str, end: str) -> Interval:
    return Interval(at(start), at(end))


def ivs(*pairs: str) -> list[Interval]:
    return [iv(pairs[i], pairs[i + 1]) for i in range(0, len(pairs), 2)]


# --- Interval itself -------------------------------------------------------


def test_interval_refuses_naive_datetimes():
    with pytest.raises(ValueError, match="timezone-aware"):
        Interval(datetime(2027, 1, 11, 9), at("10:00"))


@pytest.mark.parametrize(("start", "end"), [("10:00", "10:00"), ("11:00", "10:00")])
def test_interval_refuses_empty_or_backwards(start, end):
    with pytest.raises(ValueError, match="before its end"):
        iv(start, end)


def test_interval_is_stored_in_utc_and_compares_by_instant():
    kolkata = timezone(timedelta(hours=5, minutes=30))
    local = Interval(
        datetime(2027, 1, 11, 15, 30, tzinfo=kolkata),
        datetime(2027, 1, 11, 16, 30, tzinfo=kolkata),
    )
    assert local == iv("10:00", "11:00")
    assert local.start.tzinfo is UTC


def test_contains_is_half_open():
    lesson = iv("10:00", "11:00")
    assert lesson.contains(at("10:00"))
    assert lesson.contains(at("10:59"))
    assert not lesson.contains(at("11:00"))
    assert lesson.duration == timedelta(hours=1)


def test_span_returns_none_for_empty():
    assert span(at("10:00"), at("10:00")) is None
    assert span(at("10:00"), at("10:01")) == iv("10:00", "10:01")


# --- Operations: hand-checked cases ----------------------------------------


@pytest.mark.parametrize(
    ("given_", "expected"),
    [
        ([], []),
        (ivs("10:00", "11:00", "11:00", "12:00"), ivs("10:00", "12:00")),  # touch
        (ivs("10:00", "11:30", "11:00", "12:00"), ivs("10:00", "12:00")),  # overlap
        (
            ivs("12:00", "13:00", "09:00", "10:00"),
            ivs("09:00", "10:00", "12:00", "13:00"),
        ),
        (ivs("09:00", "17:00", "10:00", "11:00"), ivs("09:00", "17:00")),  # nested
    ],
)
def test_normalise(given_, expected):
    assert normalise(given_) == expected


def test_union_joins_groups():
    assert union(ivs("09:00", "10:00"), ivs("10:00", "11:00", "13:00", "14:00")) == ivs(
        "09:00", "11:00", "13:00", "14:00"
    )


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [
        (ivs("10:00", "12:00"), ivs("11:00", "13:00"), ivs("11:00", "12:00")),
        (ivs("10:00", "11:00"), ivs("11:00", "12:00"), []),  # touching only
        (
            ivs("09:00", "17:00"),
            ivs("08:00", "10:00", "12:00", "13:00", "16:00", "18:00"),
            ivs("09:00", "10:00", "12:00", "13:00", "16:00", "17:00"),
        ),
    ],
)
def test_intersect(a, b, expected):
    assert intersect(a, b) == expected
    assert intersect(b, a) == expected


@pytest.mark.parametrize(
    ("a", "b", "expected"),
    [
        (
            ivs("09:00", "12:00"),
            ivs("10:00", "11:00"),
            ivs("09:00", "10:00", "11:00", "12:00"),
        ),
        (ivs("09:00", "12:00"), ivs("09:00", "12:00"), []),
        (ivs("09:00", "12:00"), ivs("12:00", "13:00"), ivs("09:00", "12:00")),  # touch
        (
            ivs("09:00", "12:00"),
            ivs("08:00", "10:00", "11:00", "13:00"),
            ivs("10:00", "11:00"),
        ),
        (
            ivs("09:00", "10:00", "11:00", "12:00"),
            ivs("09:30", "11:30"),
            ivs("09:00", "09:30", "11:30", "12:00"),
        ),
    ],
)
def test_subtract(a, b, expected):
    assert subtract(a, b) == expected


def test_clip_and_total():
    busy = ivs("08:00", "10:00", "11:00", "12:00", "11:30", "13:00")
    assert clip(busy, iv("09:00", "12:00")) == ivs("09:00", "10:00", "11:00", "12:00")
    assert total(busy) == timedelta(hours=4)


# --- Operations: properties against the definition -------------------------

DAY_MINUTES = 24 * 60


@st.composite
def minute_intervals(draw) -> Interval:
    start = draw(st.integers(0, DAY_MINUTES - 1))
    length = draw(st.integers(1, 6 * 60))
    end = min(start + length, DAY_MINUTES)
    return Interval(BASE + timedelta(minutes=start), BASE + timedelta(minutes=end))


interval_lists = st.lists(minute_intervals(), max_size=8)


def covered(intervals: list[Interval]) -> set[int]:
    """The minutes of the day whose start instant lies in any interval."""
    return {
        m
        for m in range(DAY_MINUTES)
        if any(i.contains(BASE + timedelta(minutes=m)) for i in intervals)
    }


def assert_normalised(intervals: list[Interval]) -> None:
    for left, right in pairwise(intervals):
        assert left.end < right.start, "results must be sorted, disjoint, not touching"


@given(interval_lists)
def test_normalise_keeps_every_instant_and_is_tidy(a):
    result = normalise(a)
    assert_normalised(result)
    assert covered(result) == covered(a)
    assert total(a) == timedelta(minutes=len(covered(a)))


@given(interval_lists, interval_lists)
def test_set_operations_match_their_definitions(a, b):
    for result, expected in [
        (union(a, b), covered(a) | covered(b)),
        (intersect(a, b), covered(a) & covered(b)),
        (subtract(a, b), covered(a) - covered(b)),
    ]:
        assert_normalised(result)
        assert covered(result) == expected


@given(interval_lists, minute_intervals())
def test_inside_and_outside_partition_a_window(a, window):
    inside = clip(a, window)
    outside = subtract([window], a)
    assert intersect(inside, outside) == []
    assert union(inside, outside) == [window]
