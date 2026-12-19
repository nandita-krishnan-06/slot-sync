"""Search date rules (Task 030b, plan decisions D4 to D6). Pure: no database."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.availability.intervals import Interval
from app.discovery.query import (
    MAX_DAYS,
    QueryError,
    RangeSpec,
    first_of_month_after_next,
    minimum_duration,
    search_window,
    time_filter,
)

KOLKATA = ZoneInfo("Asia/Kolkata")
NEW_YORK = ZoneInfo("America/New_York")


def local(tz, y, mo, d, h=0, mi=0, s=0):
    return datetime(y, mo, d, h, mi, s, tzinfo=tz)


# Wednesday 13 January 2027, 10:17:42 in Kolkata.
NOW = local(KOLKATA, 2027, 1, 13, 10, 17, 42)


def window(spec: RangeSpec, tz: str = "Asia/Kolkata", now: datetime = NOW):
    return search_window(spec, tz, now)


def test_today_runs_from_now_to_midnight():
    assert window(RangeSpec("today")) == Interval(
        local(KOLKATA, 2027, 1, 13, 10, 17), local(KOLKATA, 2027, 1, 14)
    )


def test_tomorrow_is_the_whole_next_day():
    assert window(RangeSpec("tomorrow")) == Interval(
        local(KOLKATA, 2027, 1, 14), local(KOLKATA, 2027, 1, 15)
    )


def test_next_7_days_is_the_default_and_ends_after_day_seven():
    assert RangeSpec().preset == "next_7_days"
    assert window(RangeSpec()) == Interval(
        local(KOLKATA, 2027, 1, 13, 10, 17), local(KOLKATA, 2027, 1, 20)
    )


def test_presets_use_the_display_zone_date():
    # 01:00 UTC on the 14th is still the 13th in New York.
    now = datetime(2027, 1, 14, 1, 0, tzinfo=UTC)
    assert window(RangeSpec("today"), "America/New_York", now).end == local(
        NEW_YORK, 2027, 1, 14
    )
    assert window(RangeSpec("today"), "Asia/Kolkata", now).end == local(
        KOLKATA, 2027, 1, 15
    )


def test_tomorrow_across_a_daylight_saving_change_is_23_hours():
    now = local(NEW_YORK, 2027, 3, 13, 12)  # clocks spring forward on the 14th
    result = window(RangeSpec("tomorrow"), "America/New_York", now)
    assert result.duration == timedelta(hours=23)


def test_custom_whole_days_inclusive():
    spec = RangeSpec("custom", date(2027, 1, 15), date(2027, 1, 16))
    assert window(spec) == Interval(
        local(KOLKATA, 2027, 1, 15), local(KOLKATA, 2027, 1, 17)
    )


def test_custom_exact_bounds_cross_midnight():
    """AC-36's bounds: 23:45 to 00:30 the next day."""
    spec = RangeSpec("custom", date(2027, 1, 15), date(2027, 1, 16), 23 * 60 + 45, 30)
    assert window(spec) == Interval(
        local(KOLKATA, 2027, 1, 15, 23, 45), local(KOLKATA, 2027, 1, 16, 0, 30)
    )


def test_custom_past_part_is_cut_at_now():
    spec = RangeSpec("custom", date(2027, 1, 12), date(2027, 1, 13))
    assert window(spec).start == local(KOLKATA, 2027, 1, 13, 10, 17)


@pytest.mark.parametrize(
    ("spec", "code"),
    [
        (RangeSpec("custom", date(2027, 1, 11), date(2027, 1, 12)), "range_in_past"),
        (
            RangeSpec("custom", date(2027, 1, 13), date(2027, 1, 13), 0, 10 * 60),
            "range_in_past",
        ),
        (RangeSpec("custom", date(2027, 1, 15), date(2027, 3, 18)), "range_too_long"),
        (RangeSpec("custom", date(2027, 1, 16), date(2027, 1, 15)), "invalid_range"),
        (
            RangeSpec("custom", date(2027, 1, 15), date(2027, 1, 15), 600, 600),
            "invalid_range",
        ),
        (RangeSpec("custom", date(2027, 1, 15), None), "invalid_range"),
        (RangeSpec("custom", None, date(2027, 1, 15)), "invalid_range"),
    ],
)
def test_custom_refusals(spec, code):
    with pytest.raises(QueryError) as refused:
        window(spec)
    assert refused.value.code == code


def test_sixty_two_days_is_the_longest_custom_range():
    assert MAX_DAYS == 62
    spec = RangeSpec("custom", date(2027, 1, 15), date(2027, 3, 17))
    assert window(spec).duration == timedelta(days=62)
    with pytest.raises(QueryError):
        window(RangeSpec("custom", date(2027, 1, 15), date(2027, 3, 18)))


def test_through_next_month_ends_with_next_months_last_day():
    assert window(RangeSpec("through_next_month")) == Interval(
        local(KOLKATA, 2027, 1, 13, 10, 17), local(KOLKATA, 2027, 3, 1)
    )


@pytest.mark.parametrize(
    ("today", "first"),
    [
        (date(2027, 1, 13), date(2027, 3, 1)),
        (date(2026, 11, 30), date(2027, 1, 1)),
        (date(2026, 12, 18), date(2027, 2, 1)),
        (date(2026, 12, 31), date(2027, 2, 1)),
    ],
)
def test_first_of_month_after_next(today, first):
    assert first_of_month_after_next(today) == first


def test_the_longest_through_next_month_fits_the_custom_limit():
    # From the first of a 31-day month whose next month also has 31 days.
    now = local(KOLKATA, 2027, 7, 1, 0, 0)
    searched = window(RangeSpec("through_next_month"), now=now)
    assert searched.duration == timedelta(days=MAX_DAYS)


def test_unknown_zone_is_refused():
    with pytest.raises(QueryError) as refused:
        window(RangeSpec(), "Mars/Olympus")
    assert refused.value.code == "invalid_timezone"


@pytest.mark.parametrize(
    ("minutes", "ok"), [(4, False), (5, True), (1440, True), (1441, False)]
)
def test_minimum_duration_bounds(minutes, ok):
    if ok:
        assert minimum_duration(minutes) == timedelta(minutes=minutes)
    else:
        with pytest.raises(QueryError):
            minimum_duration(minutes)


def test_time_filter():
    assert time_filter([], "Asia/Kolkata") is None
    overnight = time_filter([(22 * 60, 2 * 60)], "Asia/Kolkata")
    assert overnight is not None and overnight.ranges == ((1320, 120),)
    for bad in ([(600, 600)], [(0, 60)] * 5):
        with pytest.raises(QueryError) as refused:
            time_filter(bad, "Asia/Kolkata")
        assert refused.value.code == "invalid_time_filter"
