"""Date-specific schedule facts (Task 029a, milestone 12).

Plain values copied from the database by the caller, like `regular.py`:

* `Cancellation`: one class on one local date did not happen (TT-04,
  decision 015). The weekly rule is untouched.
* `Holiday`: a personal academic holiday, an inclusive range of local
  dates on which regular classes do not happen (TT-04, plan decision D8).
* `ExamPeriodFacts` and `ExamFacts`: an exam period, from a local date and
  time to another, during which a separately confirmed exam timetable
  replaces the regular one (TT-06, plan decisions D2 to D6).
* `BusyBlockFacts`: a private personal commitment, already an absolute
  span (TT-05, plan decision D9). It carries no label: the engine never
  sees a block's details, so it cannot leak them (plan decision D10).

Cancellations, holidays and exams are wall-clock facts in their semester's
time zone (plan decision D12), so they live on `SemesterFacts`. Blocks
belong to the person.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime

from app.availability.intervals import require_aware

MINUTES_PER_DAY = 24 * 60


@dataclass(frozen=True, slots=True)
class Cancellation:
    """Class `class_id` does not meet on `local_date`."""

    class_id: uuid.UUID
    local_date: date


@dataclass(frozen=True, slots=True)
class Holiday:
    """Inclusive local dates with no regular classes."""

    first_day: date
    last_day: date

    def __post_init__(self) -> None:
        if self.last_day < self.first_day:
            raise ValueError("a holiday cannot end before it starts")

    def includes(self, day: date) -> bool:
        return self.first_day <= day <= self.last_day


@dataclass(frozen=True, slots=True)
class ExamFacts:
    """One exam: a local date and half-open local minutes, within one day."""

    id: uuid.UUID
    local_date: date
    start_minute: int
    end_minute: int

    def __post_init__(self) -> None:
        # The same rule as regular classes (073): no overnight exams.
        if not 0 <= self.start_minute < self.end_minute <= MINUTES_PER_DAY:
            raise ValueError("an exam must start before it ends, within one day")


@dataclass(frozen=True, slots=True)
class ExamPeriodFacts:
    """An exam period and its exam timetable, with its own readiness.

    The period runs from `start_date` at `start_minute` to `end_date` at
    `end_minute`, local time in the semester's zone, half-open. `end_minute`
    may be 1440 (24:00), so a period of whole days ends at midnight after
    its last day.
    """

    id: uuid.UUID
    start_date: date
    start_minute: int
    end_date: date
    end_minute: int
    revision: int
    confirmed_revision: int | None
    exams: tuple[ExamFacts, ...] = ()

    def __post_init__(self) -> None:
        if not 0 <= self.start_minute < MINUTES_PER_DAY:
            raise ValueError("an exam period must start between 00:00 and 23:59")
        if not 0 <= self.end_minute <= MINUTES_PER_DAY:
            raise ValueError("an exam period must end between 00:00 and 24:00")
        if (self.end_date, self.end_minute) <= (self.start_date, self.start_minute):
            raise ValueError("an exam period must start before it ends")

    @property
    def confirmed(self) -> bool:
        """Ready exactly when the owner confirmed the current revision (D5)."""
        return self.confirmed_revision == self.revision


@dataclass(frozen=True, slots=True)
class BusyBlockFacts:
    """A private busy block as an absolute span. No label, by design."""

    start: datetime
    end: datetime

    def __post_init__(self) -> None:
        require_aware(self.start, "start")
        require_aware(self.end, "end")
        if not self.start < self.end:
            raise ValueError("a busy block must start before it ends")
