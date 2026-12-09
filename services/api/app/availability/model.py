"""The engine's vocabulary: statuses, a person's facts, timeline segments.

A resolver (such as `regular.py`) produces `PersonFacts` for a window; the
calculator (`timeline.py` and later modules) never sees the database or a
time zone, only these values (Task 028 decision D2).
"""

from collections.abc import Iterable
from dataclasses import dataclass
from enum import StrEnum

from app.availability.intervals import Interval, normalise


class Status(StrEnum):
    """What is known about one person, or everyone, at an instant.

    Busy: valid busy evidence, confirmed or not (decisions 045, 074).
    Free: confirmed coverage with no busy evidence.
    Unknown: everything else. Unknown never establishes Free (003, 031).
    """

    FREE = "free"
    BUSY = "busy"
    UNKNOWN = "unknown"


@dataclass(frozen=True, slots=True)
class PersonFacts:
    """One person's schedule facts inside a window, as normalised intervals.

    `coverage` is where their schedule is confirmed complete; `busy` is
    every known commitment. The two may overlap: a class inside confirmed
    coverage is both covered and busy, and busy wins.
    """

    coverage: tuple[Interval, ...]
    busy: tuple[Interval, ...]

    @classmethod
    def of(
        cls, coverage: Iterable[Interval], busy: Iterable[Interval]
    ) -> "PersonFacts":
        return cls(tuple(normalise(coverage)), tuple(normalise(busy)))


@dataclass(frozen=True, slots=True)
class Segment:
    """A maximal stretch of one status."""

    interval: Interval
    status: Status
