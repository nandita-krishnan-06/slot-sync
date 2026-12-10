"""Wall-clock times to UTC instants (Task 028a, decision 072).

A class is a rule in local time ("Mondays 09:00 to 10:00 in Asia/Kolkata"),
not a moment. To compare people, each rule is turned into concrete UTC
intervals for the local dates a search touches. The same expansion serves
time-of-day filters, which are daily local ranges (Task 028 decision D6).

Daylight saving makes two kinds of local time awkward:

* A skipped time (clocks jump from 02:00 to 03:00, so 02:30 never happens).
  Decision 072 moves it forward by the gap: 02:30 is read as 03:30.
* A repeated time (clocks fall back from 02:00 to 01:00, so 01:30 happens
  twice). Decision 072 uses its first occurrence.

Python's `zoneinfo` does exactly this for `fold=0`: in a gap it uses the
offset from before the jump, which lands after it, and in a repeat it picks
the first. Converting through UTC matters: `astimezone` to the same zone
does not normalise a skipped time.

One refinement keeps busy time honest (Task 028 decision D3, busy edges
round outward). If a class starts at a skipped time, moving its start
forward would turn real class time into apparent free time, so a busy start
takes the earliest reading of the local time instead (`earliest=True`).
Everything else follows decision 072 unchanged.
"""

from collections.abc import Iterable, Sequence
from datetime import UTC, date, datetime, time, timedelta
from functools import cache, lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.availability.intervals import Interval, normalise, span

MINUTES_PER_DAY = 24 * 60

DailyRange = tuple[int, int]  # (start minute, end minute) in local time


@cache
def zone(name: str) -> ZoneInfo:
    """The IANA zone called name, or ValueError if there is none."""
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError(f"unknown time zone: {name!r}") from error


# Pure and called for every class on every date, with few distinct
# arguments (a month of dates times the 5-minute steps classes use), so a
# bounded cache shared by everyone in a search pays off (Task 029e).
@lru_cache(maxsize=16384)
def wall_to_instant(
    day: date, minute: int, tz: ZoneInfo, *, earliest: bool = False
) -> datetime:
    """The UTC instant of local `day` at `minute` past midnight in `tz`.

    `minute` may be 1440, which is midnight at the start of the next day
    (a class may end at 24:00). With `earliest`, a skipped or repeated time
    takes its earliest possible reading; otherwise decision 072 applies.
    """
    if not 0 <= minute <= MINUTES_PER_DAY:
        raise ValueError("minute must be between 0 and 1440")
    # Wall-clock arithmetic: add the minutes before attaching the zone, so
    # 24:00 is the next day's 00:00 however long this local day is.
    naive = datetime.combine(day, time()) + timedelta(minutes=minute)
    first = naive.replace(tzinfo=tz, fold=0).astimezone(UTC)
    if not earliest:
        return first
    return min(first, naive.replace(tzinfo=tz, fold=1).astimezone(UTC))


@lru_cache(maxsize=256)
def local_dates(window: Interval, tz: ZoneInfo) -> tuple[date, ...]:
    """Local dates whose rules could produce an instant inside window.

    Includes the day before the window starts, because a range that crosses
    midnight (22:00 to 02:00) begins on the previous date. Cached, because
    every class of a semester asks for the same window.
    """
    first = window.start.astimezone(tz).date() - timedelta(days=1)
    last = window.end.astimezone(tz).date()
    return tuple(first + timedelta(days=n) for n in range((last - first).days + 1))


def validate_range(start_minute: int, end_minute: int) -> None:
    """A daily range starts in [00:00, 24:00) and ends in [00:00, 24:00].

    An end at or before the start means the range crosses midnight. A start
    equal to the end is refused, because it could mean nothing or a whole
    day; 00:00 to 24:00 says a whole day unambiguously.
    """
    if not 0 <= start_minute < MINUTES_PER_DAY:
        raise ValueError("a range must start between 00:00 and 23:59")
    if not 0 <= end_minute <= MINUTES_PER_DAY:
        raise ValueError("a range must end between 00:00 and 24:00")
    if start_minute == end_minute:
        raise ValueError("a range's start and end must differ")


def occurrences(
    start_minute: int,
    end_minute: int,
    tz: ZoneInfo,
    window: Interval,
    *,
    weekday: int | None = None,
    busy: bool = False,
) -> list[tuple[date, Interval]]:
    """Each occurrence of a local daily range, clipped to window.

    Returns (local date the occurrence starts on, interval), in date order.
    `weekday` (ISO, 1 = Monday) limits it to one weekday, as for a weekly
    class. `busy` makes starts take their earliest reading (module
    docstring). An occurrence that daylight saving leaves empty, or that
    falls outside window, is left out.
    """
    validate_range(start_minute, end_minute)
    if weekday is not None and not 1 <= weekday <= 7:
        raise ValueError("weekday must be between 1 (Monday) and 7 (Sunday)")
    crosses_midnight = end_minute <= start_minute
    days = local_dates(window, tz)
    if weekday is not None:
        days = tuple(day for day in days if day.isoweekday() == weekday)
    result: list[tuple[date, Interval]] = []
    for day in days:
        start = wall_to_instant(day, start_minute, tz, earliest=busy)
        end_day = day + timedelta(days=1) if crosses_midnight else day
        end = wall_to_instant(end_day, end_minute, tz)
        piece = span(max(start, window.start), min(end, window.end))
        if piece is not None:
            result.append((day, piece))
    return result


def daily_spans(
    ranges: Sequence[DailyRange], tz: ZoneInfo, window: Interval
) -> list[Interval]:
    """The instants inside window covered by any daily local range.

    Used for time-of-day filters. Touching pieces join, so 22:00 to 24:00
    and 00:00 to 02:00, or one range 22:00 to 02:00, give one continuous
    overnight span each night.
    """
    pieces: Iterable[Interval] = (
        piece
        for start_minute, end_minute in ranges
        for _, piece in occurrences(start_minute, end_minute, tz, window)
    )
    return normalise(pieces)
