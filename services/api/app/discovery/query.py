"""What a search covers, as exact instants (Task 030b, plan decisions D4 to D6).

Pure: the caller passes the clock reading and the display zone, so every
rule here is testable without a database or the real time.

Dates are read in the requester's display zone (D4):
- today: from now, to the minute, until the next local midnight;
- tomorrow: the whole next local day;
- next_7_days (the default): from now until the midnight that ends the
  seventh day, today counted as the first;
- through_next_month: from now until the midnight that ends the last day of
  next month, so the Find page's day strip can show every day from today to
  the end of next month in one search (Task 037b);
- custom: whole local days from start_date to end_date, optionally starting
  at start_time on the first day and ending at end_time on the last.

Any part already in the past is cut at now, because a window that has
ended is no use to anyone. Local times that daylight saving skips or
repeats follow decision 072, like every other wall-clock time.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from app.availability.intervals import Interval
from app.availability.localtime import (
    MINUTES_PER_DAY,
    validate_range,
    wall_to_instant,
    zone,
)
from app.availability.search import TimeFilter

Preset = Literal["today", "tomorrow", "next_7_days", "through_next_month", "custom"]

# The longest custom range, in local days. Two calendar months at most, so a
# range from any day to the end of next month fits (Task 037b; it was 31,
# the size benchmarked for decision 096).
MAX_DAYS = 62
MIN_MINIMUM = 5
MAX_MINIMUM = 24 * 60
MAX_FILTER_RANGES = 4


class QueryError(ValueError):
    """An input the API refuses with 422 and this code."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def floor_minute(instant: datetime) -> datetime:
    return instant.astimezone(UTC).replace(second=0, microsecond=0)


@dataclass(frozen=True, slots=True)
class RangeSpec:
    preset: Preset = "next_7_days"
    start_date: date | None = None
    end_date: date | None = None
    start_minute: int = 0  # on start_date
    end_minute: int = MINUTES_PER_DAY  # on end_date; 1440 is the next midnight


def first_of_month_after_next(day: date) -> date:
    """The first day of the month after next: 2027-01-13 gives 2027-03-01."""
    months = day.year * 12 + day.month - 1 + 2
    return date(months // 12, months % 12 + 1, 1)


def search_window(spec: RangeSpec, timezone: str, now: datetime) -> Interval:
    """The instants to search, already cut at now."""
    try:
        tz = zone(timezone)
    except ValueError:
        raise QueryError("invalid_timezone") from None
    start_of_now = floor_minute(now)
    today = now.astimezone(tz).date()

    def midnight(day: date) -> datetime:
        return wall_to_instant(day, 0, tz)

    if spec.preset == "today":
        start, end = start_of_now, midnight(today + timedelta(days=1))
    elif spec.preset == "tomorrow":
        start = midnight(today + timedelta(days=1))
        end = midnight(today + timedelta(days=2))
    elif spec.preset == "next_7_days":
        start, end = start_of_now, midnight(today + timedelta(days=7))
    elif spec.preset == "through_next_month":
        start, end = start_of_now, midnight(first_of_month_after_next(today))
    else:
        if spec.start_date is None or spec.end_date is None:
            raise QueryError("invalid_range")
        if not (
            0 <= spec.start_minute < MINUTES_PER_DAY
            and 0 < spec.end_minute <= MINUTES_PER_DAY
        ):
            raise QueryError("invalid_range")
        if (spec.end_date - spec.start_date).days >= MAX_DAYS:
            raise QueryError("range_too_long")
        start = wall_to_instant(spec.start_date, spec.start_minute, tz)
        end = wall_to_instant(spec.end_date, spec.end_minute, tz)
        if start >= end:
            raise QueryError("invalid_range")

    if end <= start_of_now:
        raise QueryError("range_in_past")
    return Interval(max(start, start_of_now), end)


def minimum_duration(minutes: int) -> timedelta:
    if not MIN_MINIMUM <= minutes <= MAX_MINIMUM:
        raise QueryError("invalid_minimum")
    return timedelta(minutes=minutes)


def time_filter(ranges: list[tuple[int, int]], timezone: str) -> TimeFilter | None:
    """Daily ranges in the display zone, or None for the whole day (D6)."""
    if not ranges:
        return None
    if len(ranges) > MAX_FILTER_RANGES:
        raise QueryError("invalid_time_filter")
    try:
        for start, end in ranges:
            validate_range(start, end)
        return TimeFilter(timezone, tuple(ranges))
    except ValueError:
        raise QueryError("invalid_time_filter") from None
