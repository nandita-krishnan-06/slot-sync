"""Score timetable extraction against truth files (Task 027a, decision D8).

Extraction proposes weekly classes in the milestone 9 save shape plus
`flags`. This module compares a proposal with a fixture's truth and counts
what a student would have to fix during review. It has no extraction code of
its own, so the same harness scores every engine and every revision of the
layout reader.

Two numbers matter (D8):
- accuracy: the share of true classes extracted with every field right;
- unflagged_wrong: proposed rows that are wrong in a field no flag warns
  about. A wrong time that looks normal is the costly mistake, because the
  milestone 9 overlap checks cannot catch it, so the bar demands zero.
"""

import json
import os
import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, fields
from pathlib import Path

FIXTURES = Path(__file__).parent / "fixtures"
KINDS = ("images", "text")
SPLITS = ("tuning", "heldout")
# A directory outside the repository with the owner's real timetables and a
# truth.json in the same format. Real timetables are personal data, so they
# are never committed (D8).
PRIVATE_ENV = "SLOTSYNC_PRIVATE_FIXTURES"

# The flag vocabulary from decision D6, grouped by the field each one warns
# about. A flag counts only for the field it describes: a missing classroom
# does not excuse a wrong start time.
TIME_FLAGS = frozenset(
    {
        "low_confidence",
        "time_inferred",
        "merged_span",
        "unusual_time",
        "overlap",
        "duplicate",
    }
)
SUBJECT_FLAGS = frozenset({"low_confidence", "subject_missing", "batch_split"})
CLASSROOM_FLAGS = frozenset({"low_confidence", "classroom_missing", "batch_split"})
KNOWN_FLAGS = TIME_FLAGS | SUBJECT_FLAGS | CLASSROOM_FLAGS

ACCURACY_BAR = 0.9


@dataclass(frozen=True)
class Case:
    """One fixture: an image or a pasted text, with the classes it shows."""

    kind: str
    split: str
    path: Path
    format: str
    classes: tuple[Mapping, ...]
    # False for layouts outside milestone 10's scope: extraction must not
    # propose wrong rows for them, but is not expected to read them.
    supported: bool = True

    @property
    def name(self) -> str:
        return f"{self.kind}/{self.split}/{self.path.name}"


def _read_cases(directory: Path, kind: str | None, split: str) -> list[Case]:
    truth = json.loads((directory / "truth.json").read_text(encoding="utf-8"))
    return [
        Case(
            kind or ("text" if c["file"].endswith(".txt") else "images"),
            split,
            directory / c["file"],
            c["format"],
            tuple(c["classes"]),
            c.get("supported", True),
        )
        for c in truth["cases"]
    ]


def load_cases(kind: str, split: str) -> list[Case]:
    """Committed synthetic fixtures for one input kind and split."""
    if kind not in KINDS or split not in SPLITS:
        raise ValueError(f"unknown fixture set {kind}/{split}")
    return _read_cases(FIXTURES / kind / split, kind, split)


def private_cases() -> list[Case]:
    """The owner's real samples, or nothing when the variable is unset."""
    root = os.environ.get(PRIVATE_ENV)
    if not root:
        return []
    return _read_cases(Path(root), None, "private")


def _norm(value: str | None) -> str:
    if value is None:
        return ""
    text = re.sub(r"\s+", " ", value).strip().casefold()
    return re.sub(r"^room\s+", "", text)


def _slot(row: Mapping) -> tuple[int, str, str]:
    return (int(row["weekday"]), row["start"], row["end"])


def _subject_ok(proposed: Mapping, true: Mapping) -> bool:
    accepted = [true["subject"], *true.get("subject_accept", [])]
    return _norm(proposed.get("subject")) in {_norm(s) for s in accepted}


def _classroom_ok(proposed: Mapping, true: Mapping) -> bool:
    return _norm(proposed.get("classroom")) == _norm(true.get("classroom"))


@dataclass
class Score:
    classes: int = 0
    found: int = 0  # true slots (weekday, start, end) that were proposed
    missed: int = 0
    spurious: int = 0  # proposed rows whose slot is not a true class
    subject_wrong: int = 0
    classroom_wrong: int = 0
    fully_correct: int = 0
    unflagged_wrong: int = 0
    unflagged_wrong_time: int = 0  # the part of unflagged_wrong that is a time
    unknown_flags: set[str] = field(default_factory=set)

    @property
    def accuracy(self) -> float:
        return self.fully_correct / self.classes if self.classes else 1.0

    @property
    def edits(self) -> int:
        """Corrections in review: add, delete, or fix a field."""
        return self.missed + self.spurious + self.subject_wrong + self.classroom_wrong

    def __add__(self, other: "Score") -> "Score":
        out = Score()
        for f in fields(Score):
            a, b = getattr(self, f.name), getattr(other, f.name)
            setattr(out, f.name, a | b if f.name == "unknown_flags" else a + b)
        return out


def score(proposed: Iterable[Mapping], truth: Sequence[Mapping]) -> Score:
    """Compare one proposal with one fixture's truth.

    Rows are matched on (weekday, start, end). A row with a wrong time is
    therefore spurious, and its true class is missed: both are visible in
    review, but only a flag tells the student to look closely.
    """
    by_slot = {_slot(t): t for t in truth}
    result = Score(classes=len(truth))
    seen: set[tuple[int, str, str]] = set()
    for row in proposed:
        flags = set(row.get("flags", ()))
        result.unknown_flags |= flags - KNOWN_FLAGS
        slot = _slot(row)
        true = by_slot.get(slot)
        if true is None or slot in seen:
            result.spurious += 1
            if not flags & TIME_FLAGS:
                result.unflagged_wrong += 1
                result.unflagged_wrong_time += 1
            continue
        seen.add(slot)
        result.found += 1
        subject_ok, classroom_ok = _subject_ok(row, true), _classroom_ok(row, true)
        result.subject_wrong += not subject_ok
        result.classroom_wrong += not classroom_ok
        result.fully_correct += subject_ok and classroom_ok
        unwarned = (not subject_ok and not flags & SUBJECT_FLAGS) or (
            not classroom_ok and not flags & CLASSROOM_FLAGS
        )
        result.unflagged_wrong += unwarned
    result.missed = result.classes - result.found
    return result


def meets_bar(result: Score) -> bool:
    """Decision D8: no unflagged mistakes and at least 90% fully correct."""
    return result.unflagged_wrong == 0 and result.accuracy >= ACCURACY_BAR


def report(rows: Iterable[tuple[str, Score]]) -> str:
    """A plain-text table, one line per fixture, for test output and PRs."""
    heading = (
        f"{'fixture':44} {'correct':>9} {'missed':>6} {'spurious':>8} "
        f"{'unflagged':>9} {'of them times':>13}"
    )
    lines = [heading]
    for name, s in rows:
        lines.append(
            f"{name:44} {s.fully_correct:>4}/{s.classes:<4} {s.missed:>6} {s.spurious:>8}"
            f" {s.unflagged_wrong:>9} {s.unflagged_wrong_time:>13}"
        )
    return "\n".join(lines)
