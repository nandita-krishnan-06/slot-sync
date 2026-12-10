"""Pure timetable rules: no database, no request objects (Task 026).

Keeping parsing, formatting and time zone logic here lets table-driven unit
tests cover every case quickly, and lets the service and (later) the
availability engine share one definition of each rule.
"""

import re
from datetime import date, datetime
from functools import cache
from zoneinfo import ZoneInfo, available_timezones

from app.timetable.models import MINUTES_PER_DAY

_HHMM = re.compile(r"^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$")

WEEKDAYS = (
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
)


def parse_hhmm(value: str) -> int:
    """'09:30' -> 570. Accepts 00:00 to 23:59, and 24:00 for end of day."""
    match = _HHMM.fullmatch(value)
    if match is None:
        raise ValueError("must be a time from 00:00 to 24:00 in HH:MM form")
    if value == "24:00":
        return MINUTES_PER_DAY
    return int(match.group(1)) * 60 + int(match.group(2))


WALL_EPOCH = date(2000, 1, 1)  # matches the database's WALL_EPOCH (029c)


def wall_minute(day: date, minute: int) -> int:
    """A local date and minute as one number, for comparing wall-clock spans
    that cross midnight: minutes since 2000-01-01 00:00 local time."""
    return (day - WALL_EPOCH).days * MINUTES_PER_DAY + minute


def format_hhmm(minutes: int) -> str:
    """570 -> '09:30'; 1440 -> '24:00'."""
    if not 0 <= minutes <= MINUTES_PER_DAY:
        raise ValueError("minutes must be between 0 and 1440")
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def semester_number(year: int, term: int) -> str:
    """The label students use: first year, second semester is '1-2'."""
    return f"{year}-{term}"


@cache
def timezone_names() -> tuple[str, ...]:
    """IANA zone names offered to students, sorted.

    From the tz database that zoneinfo uses (the `tzdata` package on
    Windows). Leaves out internal entries such as 'Factory' and 'localtime':
    only Area/Location names and UTC.
    """
    names = {n for n in available_timezones() if "/" in n or n == "UTC"}
    return tuple(sorted(names))


def is_timezone(name: str) -> bool:
    return name in timezone_names()


def local_weekday(timezone: str, now: datetime) -> int:
    """ISO weekday (1 = Monday) at instant `now` in `timezone`.

    `now` must be timezone-aware; a naive datetime has no single meaning.
    """
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    return now.astimezone(ZoneInfo(timezone)).isoweekday()


Slot = tuple[int, int, int]  # (weekday, start_minute, end_minute)


def overlaps(a: Slot, b: Slot) -> bool:
    """Half-open intervals on the same weekday intersect.

    [10:00, 11:00) and [11:00, 12:00) do not overlap: the first ends exactly
    where the second begins (AC-12).
    """
    return a[0] == b[0] and a[1] < b[2] and b[1] < a[2]


def overlapping_pairs(slots: list[Slot]) -> list[tuple[int, int]]:
    """Every pair (i, j), i < j, of positions in `slots` that overlap.

    Checks all pairs. A week holds at most 100 classes, so this is at most
    4,950 comparisons, and listing every conflict lets the editor flag each
    one rather than only the first.
    """
    return [
        (i, j)
        for i in range(len(slots))
        for j in range(i + 1, len(slots))
        if overlaps(slots[i], slots[j])
    ]


def availability_changed(old: list[Slot], new: list[Slot]) -> bool:
    """True when the week's busy times differ, whatever the labels say.

    Compares the multisets of (weekday, start, end). Subject and classroom
    edits, and two classes trading places, leave the busy times as they
    were, so readiness is kept (Task 026 decision D9, AC-30).
    """
    return sorted(old) != sorted(new)
