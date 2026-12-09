"""Shapes shared by the extraction steps (Task 027b).

Extraction turns a timetable image or pasted text into a *proposal*: weekly
classes in the milestone 9 save shape, each with flags that tell the student
which fields to check. A proposal is never saved here. The student reviews it
in the editor and saves through the milestone 9 endpoint (decision D5).
"""

from dataclasses import dataclass, field
from typing import Literal

# Decision D6. Each flag names what the student should check.
Flag = Literal[
    "low_confidence",  # OCR was unsure of some words in this class
    "time_inferred",  # am or pm was guessed, for example "2.00 - 2.50"
    "merged_span",  # the class may cover more or fewer periods than shown
    "unusual_time",  # starts before 07:00 or ends after 21:00
    "overlap",  # overlaps another proposed class
    "duplicate",  # the same time as another proposed class
    "subject_missing",
    "batch_split",  # one cell names several batches; keep only yours
    "classroom_missing",
]

Layout = Literal[
    "grid_days_as_rows",
    "grid_days_as_columns",
    "list",
    "table_export",
    "not_recognised",
]


@dataclass
class Phrase:
    """A run of words OCR read on one line, with its box in image pixels."""

    text: str
    x0: float
    y0: float
    x1: float
    y1: float
    conf: float = 1.0  # 0 to 1; pasted text is always 1

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def h(self) -> float:
        return self.y1 - self.y0

    @property
    def w(self) -> float:
        return self.x1 - self.x0


@dataclass
class ProposedClass:
    weekday: int  # ISO, 1 = Monday
    start: int  # minutes since local midnight
    end: int
    subject: str | None
    classroom: str | None
    flags: set[str] = field(default_factory=set)


@dataclass
class Proposal:
    layout: Layout
    classes: list[ProposedClass]
    words_read: int  # how much text was found, even when no layout was
