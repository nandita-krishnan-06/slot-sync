"""Wall-clock to UTC conversion and daily ranges (Task 028a, decision 072).

The zones cover no daylight saving (Asia/Kolkata, UTC), the common one-hour
shifts (America/New_York, Europe/London), a 30-minute shift
(Australia/Lord_Howe) and a shift at midnight, where a whole day starts at
01:00 (America/Santiago).
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.availability.intervals import Interval, normalise
from app.availability.localtime import (
    daily_spans,
    local_dates,
    occurrences,
    wall_to_instant,
    zone,
)

KOLKATA = zone("Asia/Kolkata")
NEW_YORK = zone("America/New_York")


def utc(*parts: int) -> datetime:
    return datetime(*parts, tzinfo=UTC)


# --- One local time ---------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "day", "minute", "expected", "earliest_expected"),
    [
        # No daylight saving.
        ("Asia/Kolkata", date(2027, 1, 11), 9 * 60, utc(2027, 1, 11, 3, 30), None),
        ("UTC", date(2027, 1, 11), 9 * 60, utc(2027, 1, 11, 9), None),
        # 24:00 is the next local midnight.
        ("Asia/Kolkata", date(2027, 1, 11), 1440, utc(2027, 1, 11, 18, 30), None),
        # Skipped 02:30 (New York jumps 02:00 -> 03:00) moves forward to 03:30
        # EDT; the earliest reading is 01:30 EST.
        (
            "America/New_York",
            date(2026, 3, 8),
            150,
            utc(2026, 3, 8, 7, 30),
            utc(2026, 3, 8, 6, 30),
        ),
        # Repeated 01:30 (falls back 02:00 -> 01:00) is the first, EDT.
        ("America/New_York", date(2026, 11, 1), 90, utc(2026, 11, 1, 5, 30), None),
        # London: 01:30 skipped on 29 March, repeated on 25 October.
        (
            "Europe/London",
            date(2026, 3, 29),
            90,
            utc(2026, 3, 29, 1, 30),
            utc(2026, 3, 29, 0, 30),
        ),
        ("Europe/London", date(2026, 10, 25), 90, utc(2026, 10, 25, 0, 30), None),
        # Lord Howe shifts by 30 minutes: 02:15 skipped, 01:45 repeated.
        (
            "Australia/Lord_Howe",
            date(2026, 10, 4),
            135,
            utc(2026, 10, 3, 15, 45),
            utc(2026, 10, 3, 15, 15),
        ),
        ("Australia/Lord_Howe", date(2026, 4, 5), 105, utc(2026, 4, 4, 14, 45), None),
        # Santiago skips midnight: the day begins at 01:00 (-03).
        (
            "America/Santiago",
            date(2026, 9, 6),
            0,
            utc(2026, 9, 6, 4),
            utc(2026, 9, 6, 3),
        ),
    ],
)
def test_wall_to_instant(name, day, minute, expected, earliest_expected):
    tz = zone(name)
    assert wall_to_instant(day, minute, tz) == expected
    assert wall_to_instant(day, minute, tz, earliest=True) == (
        earliest_expected or expected
    )


@pytest.mark.parametrize("minute", [-1, 1441])
def test_wall_to_instant_refuses_minutes_outside_the_day(minute):
    with pytest.raises(ValueError):
        wall_to_instant(date(2027, 1, 11), minute, KOLKATA)


@pytest.mark.parametrize(
    "name", ["Mars/Olympus", "", "../etc/passwd", "/etc/localtime"]
)
def test_unknown_zones_are_refused(name):
    with pytest.raises(ValueError, match="unknown time zone"):
        zone(name)


SWEEP_ZONES = [
    "Asia/Kolkata",
    "UTC",
    "America/New_York",
    "Europe/London",
    "Australia/Lord_Howe",
    "America/Santiago",
]


@given(
    st.sampled_from(SWEEP_ZONES),
    st.dates(date(2026, 1, 1), date(2027, 12, 31)),
    st.integers(0, 1440),
)
def test_readings_differ_from_the_wall_clock_only_by_a_skipped_gap(name, day, minute):
    """A local time reads back as itself, or a skipped one shifted by its gap."""
    tz = zone(name)
    wall = datetime.combine(day, datetime.min.time()) + timedelta(minutes=minute)
    default = wall_to_instant(day, minute, tz)
    earliest = wall_to_instant(day, minute, tz, earliest=True)
    assert earliest <= default
    forward = default.astimezone(tz).replace(tzinfo=None) - wall
    backward = wall - earliest.astimezone(tz).replace(tzinfo=None)
    assert timedelta(0) <= forward <= timedelta(hours=1)
    assert forward == backward  # both zero, or both the gap's length


# --- Daily ranges and weekly classes ----------------------------------------


def test_weekly_class_occurs_on_its_weekday_only():
    window = Interval(utc(2027, 1, 10), utc(2027, 1, 25))
    result = occurrences(9 * 60, 10 * 60, KOLKATA, window, weekday=1)
    assert result == [
        (date(2027, 1, 11), Interval(utc(2027, 1, 11, 3, 30), utc(2027, 1, 11, 4, 30))),
        (date(2027, 1, 18), Interval(utc(2027, 1, 18, 3, 30), utc(2027, 1, 18, 4, 30))),
    ]


def test_occurrences_are_clipped_to_the_window():
    window = Interval(utc(2027, 1, 11, 4), utc(2027, 1, 11, 12))
    result = occurrences(9 * 60, 10 * 60, KOLKATA, window, weekday=1)
    assert result == [
        (date(2027, 1, 11), Interval(utc(2027, 1, 11, 4), utc(2027, 1, 11, 4, 30)))
    ]


def test_class_across_a_repeated_hour_lasts_longer():
    """01:00 to 02:00 on New York's fall-back night spans two real hours."""
    window = Interval(utc(2026, 10, 31), utc(2026, 11, 3))
    result = occurrences(60, 120, NEW_YORK, window, weekday=7)
    assert result == [
        (date(2026, 11, 1), Interval(utc(2026, 11, 1, 5), utc(2026, 11, 1, 7)))
    ]


def test_busy_start_in_a_skipped_hour_keeps_the_class_visible():
    """02:00 to 03:00 never happens on spring-forward night.

    Decision 072 alone reads both ends as 03:00 EDT, an empty span. As busy
    evidence the start takes its earliest reading, 01:00 EST, so the hour
    stays busy instead of silently becoming free time.
    """
    window = Interval(utc(2026, 3, 7), utc(2026, 3, 10))
    assert occurrences(120, 180, NEW_YORK, window, weekday=7) == []
    assert occurrences(120, 180, NEW_YORK, window, weekday=7, busy=True) == [
        (date(2026, 3, 8), Interval(utc(2026, 3, 8, 6), utc(2026, 3, 8, 7)))
    ]
    # A class from 02:30 to 04:00: the filter reading starts at 03:30 EDT,
    # the busy reading at 01:30 EST.
    assert occurrences(150, 240, NEW_YORK, window, weekday=7) == [
        (date(2026, 3, 8), Interval(utc(2026, 3, 8, 7, 30), utc(2026, 3, 8, 8)))
    ]
    assert occurrences(150, 240, NEW_YORK, window, weekday=7, busy=True) == [
        (date(2026, 3, 8), Interval(utc(2026, 3, 8, 6, 30), utc(2026, 3, 8, 8)))
    ]


@pytest.mark.parametrize(
    ("name", "day", "hours"),
    [
        ("America/New_York", date(2026, 3, 8), 23),
        ("America/New_York", date(2026, 11, 1), 25),
        ("America/Santiago", date(2026, 9, 6), 23),
        ("Australia/Lord_Howe", date(2026, 10, 4), 23.5),
        ("Asia/Kolkata", date(2026, 3, 8), 24),
    ],
)
def test_local_days_can_be_shorter_or_longer(name, day, hours):
    tz = zone(name)
    window = Interval(utc(2026, 1, 1), utc(2027, 1, 1))
    lengths = {d: piece.duration for d, piece in occurrences(0, 1440, tz, window)}
    assert lengths[day] == timedelta(hours=hours)


def test_overnight_range_is_one_span_per_night():
    """22:00 to 02:00 joins across midnight, however it is written."""
    window = Interval(
        wall_to_instant(date(2027, 1, 11), 0, KOLKATA),
        wall_to_instant(date(2027, 1, 13), 0, KOLKATA),
    )
    expected = [
        Interval(
            utc(2027, 1, 10, 18, 30), utc(2027, 1, 10, 20, 30)
        ),  # 00:00-02:00 on the 11th
        Interval(utc(2027, 1, 11, 16, 30), utc(2027, 1, 11, 20, 30)),  # 22:00-02:00
        Interval(
            utc(2027, 1, 12, 16, 30), utc(2027, 1, 12, 18, 30)
        ),  # 22:00-24:00, clipped
    ]
    assert daily_spans([(22 * 60, 2 * 60)], KOLKATA, window) == expected
    assert daily_spans([(22 * 60, 1440), (0, 2 * 60)], KOLKATA, window) == expected


@pytest.mark.parametrize(
    ("start", "end", "weekday"),
    [
        (600, 600, None),
        (1440, 60, None),
        (-1, 60, None),
        (60, 1441, None),
        (60, 120, 8),
    ],
)
def test_invalid_ranges_are_refused(start, end, weekday):
    window = Interval(utc(2027, 1, 11), utc(2027, 1, 12))
    with pytest.raises(ValueError):
        occurrences(start, end, KOLKATA, window, weekday=weekday)


def test_local_dates_include_the_previous_day():
    window = Interval(utc(2027, 1, 11, 12), utc(2027, 1, 12, 12))
    assert local_dates(window, KOLKATA) == (
        date(2027, 1, 10),
        date(2027, 1, 11),
        date(2027, 1, 12),
    )


@given(
    st.sampled_from(SWEEP_ZONES),
    st.datetimes(datetime(2026, 1, 1), datetime(2027, 12, 1), timezones=st.just(UTC)),
    st.integers(1, 10 * 24 * 60),
)
def test_whole_days_tile_any_window_exactly(name, start, minutes):
    """00:00 to 24:00 every day covers every instant once, DST or not."""
    window = Interval(start, start + timedelta(minutes=minutes))
    pieces = [piece for _, piece in occurrences(0, 1440, zone(name), window)]
    assert normalise(pieces) == [window]
    assert sum((p.duration for p in pieces), timedelta()) == window.duration
