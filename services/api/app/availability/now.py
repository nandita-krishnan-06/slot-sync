"""Free-until for one person at one instant (Task 028d; PRD NOW-01, NOW-02).

If a person is known Free at `at`, free-until is the first instant that
continuous known-Free status ends: at a commitment (`busy`) or where
confirmed coverage ends (`coverage_end`), whichever comes first. Remaining
time counts from `at` itself, so it may include seconds.

The search looks ahead a bounded horizon, 7 days by default (plan decision
D9). A regular timetable repeats every week, so a person with no class in
7 days has none at all; past that the answer is "free for at least the
horizon" (`horizon`) rather than an invented end.

It uses the same person timeline as the common search, so Home and Find a
Slot can never disagree about one person (decision 033).

`observe` (Task 031a) answers both questions Home needs from one timeline:
the free-until claim, if any, and the next instant this person's status
changes at all. Home refreshes at the earliest such instant across friends,
so a friend whose class ends appears without waiting for a periodic check.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

from app.availability.intervals import Interval, require_aware
from app.availability.model import PersonFacts, Status
from app.availability.timeline import person_timeline

DEFAULT_HORIZON = timedelta(days=7)
MAX_HORIZON = timedelta(days=31)


class FreeUntilReason(StrEnum):
    BUSY = "busy"
    COVERAGE_END = "coverage_end"
    HORIZON = "horizon"


@dataclass(frozen=True, slots=True)
class FreeUntil:
    until: datetime
    reason: FreeUntilReason
    remaining: timedelta


@dataclass(frozen=True, slots=True)
class Observation:
    """One person at one instant.

    `status` is what they are at `at`. `free_until` is set only when they
    are Free. `next_change` is the first instant within the horizon at which
    their status differs from `status`, or None if it holds throughout.
    """

    status: Status
    free_until: FreeUntil | None
    next_change: datetime | None


def observe(
    facts: PersonFacts, at: datetime, horizon: timedelta = DEFAULT_HORIZON
) -> Observation:
    """The person's status at `at`, its free-until claim and next change.

    `facts` must be resolved for at least `[at, at + horizon)`.
    """
    require_aware(at, "at")
    if not timedelta(0) < horizon <= MAX_HORIZON:
        raise ValueError("the horizon must be positive and at most 31 days")
    window = Interval(at, at + horizon)
    segments = person_timeline(facts, window)
    first = segments[0]
    end = first.interval.end
    next_change = None if end == window.end else end
    if first.status is not Status.FREE:
        return Observation(first.status, None, next_change)
    if next_change is None:
        reason = FreeUntilReason.HORIZON
    elif segments[1].status is Status.BUSY:
        reason = FreeUntilReason.BUSY
    else:
        reason = FreeUntilReason.COVERAGE_END
    return Observation(
        first.status, FreeUntil(end, reason, end - window.start), next_change
    )


def free_until(
    facts: PersonFacts, at: datetime, horizon: timedelta = DEFAULT_HORIZON
) -> FreeUntil | None:
    """When the person's current known-Free stretch ends, or None.

    None means they are Busy or Unknown at `at`: no Free claim is made.
    `facts` must be resolved for at least `[at, at + horizon)`.
    """
    return observe(facts, at, horizon).free_until
