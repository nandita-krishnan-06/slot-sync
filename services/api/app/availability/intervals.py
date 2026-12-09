"""Half-open intervals on one UTC timeline (Task 028a).

Every span is [start, end): it contains its start and not its end, so
[10:00, 11:00) and [11:00, 12:00) touch without overlapping, and a length is
simply end - start (decision 017, AC-12). Instants are timezone-aware
datetimes stored in UTC, so intervals from people in different time zones
compare directly (TIME-02).

The operations take any iterable of intervals and return a *normalised*
list: sorted, with overlapping or touching spans joined, so no two results
overlap or touch. Every function here is pure and runs in O(n log n) at
most, dominated by sorting.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta


def require_aware(value: datetime, name: str = "instant") -> None:
    """Refuse a naive datetime: without a zone it names no single instant."""
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{name} must be timezone-aware")


@dataclass(frozen=True, order=True, slots=True)
class Interval:
    """A non-empty half-open span [start, end) of UTC instants."""

    start: datetime
    end: datetime

    def __post_init__(self) -> None:
        # Fast path: the engine builds most intervals from UTC instants.
        if self.start.tzinfo is not UTC or self.end.tzinfo is not UTC:
            require_aware(self.start, "start")
            require_aware(self.end, "end")
            # Store UTC so equal instants look equal when printed and sorted.
            object.__setattr__(self, "start", self.start.astimezone(UTC))
            object.__setattr__(self, "end", self.end.astimezone(UTC))
        if not self.start < self.end:
            raise ValueError("an interval's start must be before its end")

    @property
    def duration(self) -> timedelta:
        return self.end - self.start

    def contains(self, instant: datetime) -> bool:
        """Half-open membership: the end itself is outside."""
        require_aware(instant)
        return self.start <= instant < self.end


def span(start: datetime, end: datetime) -> Interval | None:
    """An interval, or None when start is not before end (an empty span)."""
    if start < end:
        return Interval(start, end)  # checks both are timezone-aware
    require_aware(start, "start")
    require_aware(end, "end")
    return None


def normalise(intervals: Iterable[Interval]) -> list[Interval]:
    """Sort and join overlapping or touching intervals.

    [09:00, 10:00) and [10:00, 11:00) become [09:00, 11:00): together they
    leave no instant uncovered, so keeping them apart would only make later
    steps treat one continuous stretch as two.
    """
    result: list[Interval] = []
    for item in sorted(intervals):
        if result and item.start <= result[-1].end:
            if item.end > result[-1].end:
                result[-1] = Interval(result[-1].start, item.end)
        else:
            result.append(item)
    return result


def union(*groups: Iterable[Interval]) -> list[Interval]:
    """Every instant in any group, normalised."""
    return normalise(item for group in groups for item in group)


def intersect(a: Iterable[Interval], b: Iterable[Interval]) -> list[Interval]:
    """Instants in both a and b, normalised.

    Walks the two sorted lists together (a merge), so it costs O(n + m)
    after normalising.
    """
    left, right = normalise(a), normalise(b)
    result: list[Interval] = []
    i = j = 0
    while i < len(left) and j < len(right):
        piece = span(max(left[i].start, right[j].start), min(left[i].end, right[j].end))
        if piece is not None:
            result.append(piece)
        # Advance whichever interval finishes first; the other may still
        # overlap the next one on the opposite side.
        if left[i].end <= right[j].end:
            i += 1
        else:
            j += 1
    return result


def subtract(a: Iterable[Interval], b: Iterable[Interval]) -> list[Interval]:
    """Instants in a and not in b, normalised.

    Removing [10:00, 11:00) from [09:00, 12:00) leaves [09:00, 10:00) and
    [11:00, 12:00): half-open edges mean nothing is lost or double-counted
    at 10:00 or 11:00.
    """
    holes = normalise(b)
    result: list[Interval] = []
    j = 0
    for item in normalise(a):
        cursor = item.start
        # Skip holes that end before this interval starts.
        while j < len(holes) and holes[j].end <= cursor:
            j += 1
        k = j
        while k < len(holes) and holes[k].start < item.end:
            piece = span(cursor, holes[k].start)
            if piece is not None:
                result.append(piece)
            cursor = max(cursor, holes[k].end)
            k += 1
        piece = span(cursor, item.end)
        if piece is not None:
            result.append(piece)
    return result


def clip(intervals: Iterable[Interval], window: Interval) -> list[Interval]:
    """The parts of intervals inside window, normalised."""
    return intersect(intervals, [window])


def total(intervals: Iterable[Interval]) -> timedelta:
    """Length of the instants covered, counting overlaps once."""
    return sum((item.duration for item in normalise(intervals)), timedelta())
