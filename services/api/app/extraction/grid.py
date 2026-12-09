"""Turning a timetable grid into classes (Task 027b).

Images and pasted spreadsheets both end up here as a Grid: columns that each
cover one time range, and rows that each belong to one weekday, holding
cells of text. A cell may cover several columns: a merged lab cell.
"""

from dataclasses import dataclass, field

from app.extraction.cells import is_batch_split, is_break, looks_like_lab, split_cell
from app.extraction.clock import TimeRange
from app.extraction.model import ProposedClass

LOW_CONFIDENCE = 0.8  # RapidOCR line score below which a word may be misread


@dataclass
class Cell:
    lines: list[str]
    first: int  # first column index
    last: int  # last column index, inclusive
    conf: float = 1.0
    span_uncertain: bool = False


@dataclass
class Grid:
    columns: list[TimeRange | None]  # None: a break or a label column
    rows: list[tuple[int, list[Cell]]]  # (weekday, cells)
    legend: dict[str, tuple[str | None, str | None]] = field(default_factory=dict)
    # Spreadsheets copy a merged cell as its value followed by empty cells,
    # so a lab followed by empty periods may be longer than it looks.
    blanks_may_be_merges: bool = False


def _class_from(cell: Cell, weekday: int, grid: Grid) -> ProposedClass | None:
    cols = grid.columns[cell.first : cell.last + 1]
    if not cols or cols[0] is None or cols[-1] is None:
        return None
    subject, room = split_cell(cell.lines)
    if is_break(subject):
        return None
    flags: set[str] = set()
    if subject and subject.upper() in grid.legend:
        _name, legend_room = grid.legend[subject.upper()]
        room = room or legend_room
    if any(c is not None and c.inferred for c in cols):
        flags.add("time_inferred")
    if cell.span_uncertain:
        flags.add("merged_span")
    if cell.conf < LOW_CONFIDENCE:
        flags.add("low_confidence")
    if is_batch_split(subject):
        flags.add("batch_split")
    if not subject:
        flags.add("subject_missing")
    if not room:
        flags.add("classroom_missing")
    return ProposedClass(weekday, cols[0].start, cols[-1].end, subject, room, flags)


def _merge_repeats(classes: list[ProposedClass]) -> list[ProposedClass]:
    """Back-to-back cells with the same class are one longer class: people
    often type a two-period lab into both cells."""
    out: list[ProposedClass] = []
    for c in sorted(classes, key=lambda c: (c.weekday, c.start)):
        prev = out[-1] if out else None
        if (
            prev
            and prev.weekday == c.weekday
            and prev.end == c.start
            and prev.subject == c.subject
            and prev.classroom == c.classroom
        ):
            prev.end = c.end
            prev.flags |= c.flags
        else:
            out.append(c)
    return out


def interpret(grid: Grid) -> list[ProposedClass]:
    classes = []
    for weekday, cells in grid.rows:
        used = {i for c in cells for i in range(c.first, c.last + 1)}
        for cell in cells:
            got = _class_from(cell, weekday, grid)
            if got is None:
                continue
            nxt = cell.last + 1
            if (
                grid.blanks_may_be_merges
                and looks_like_lab(got.subject)
                and nxt < len(grid.columns)
                and nxt not in used
                and grid.columns[nxt] is not None
                and grid.columns[nxt].start == got.end
            ):
                got.flags.add("merged_span")
            classes.append(got)
    return _merge_repeats(classes)
