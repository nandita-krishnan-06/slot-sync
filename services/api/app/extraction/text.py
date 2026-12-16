"""Reading pasted timetable text (Task 027b, decision D12).

What lands on the clipboard depends on where it was copied from:

- spreadsheets and web tables give tab-separated rows, so cells are exact;
- app exports give comma-separated records with a header row;
- messages and notes give free lines, read by `lines.py`.

No OCR runs, so pasted text never carries `low_confidence`.
"""

import csv
import io
import re

from app.extraction.clock import day_alone, find_ranges, single_range
from app.extraction.grid import Cell, Grid, interpret
from app.extraction.lines import parse_lines
from app.extraction.model import Proposal, ProposedClass
from app.extraction.slots import from_slot_matrix

MAX_CHARS = 20_000

_HEADER_WORDS = {
    "day": ("day", "weekday"),
    "start": ("start", "from", "begins", "start time"),
    "end": ("end", "to", "ends", "end time", "till"),
    "subject": ("subject", "course", "class", "title", "course title", "name"),
    "classroom": ("room", "classroom", "venue", "location", "hall"),
}


def _matrix(text: str) -> list[list[str]] | None:
    rows = [line.split("\t") for line in text.split("\n")]
    if sum(1 for r in rows if len(r) >= 3) < 2:
        return None
    width = max(len(r) for r in rows)
    return [
        [c.strip() for c in r] + [""] * (width - len(r))
        for r in rows
        if any(c.strip() for c in r)
    ]


def _transpose(m: list[list[str]]) -> list[list[str]]:
    return [list(col) for col in zip(*m, strict=True)]


def _grid_from_matrix(m: list[list[str]]) -> tuple[Grid, str] | None:
    """Days down the first column, or across one row (then transposed)."""
    down = sum(1 for r in m if r and day_alone(r[0]))
    across = max((sum(1 for c in r if day_alone(c)) for r in m), default=0)
    layout = "grid_days_as_rows"
    if across > down:
        m = _transpose(m)
        layout = "grid_days_as_columns"
    day_rows = [i for i, r in enumerate(m) if r and day_alone(r[0])]
    if len(day_rows) < 1:
        return None
    header = m[: day_rows[0]]
    columns = [
        single_range(" ".join(r[j] for r in header if r[j])) for j in range(len(m[0]))
    ]
    columns[0] = None  # the day label column
    if sum(1 for c in columns if c) < 1:
        return None
    rows = []
    for i in day_rows:
        cells = [Cell([v], j, j) for j, v in enumerate(m[i]) if j > 0 and v]
        rows.append((day_alone(m[i][0]), cells))
    return Grid(columns, rows, blanks_may_be_merges=True), layout


def _header_map(header: list[str]) -> dict[str, int] | None:
    found = {}
    for idx, name in enumerate(h.strip().lower() for h in header):
        for key, words in _HEADER_WORDS.items():
            if name in words and key not in found:
                found[key] = idx
    return found if {"day", "start", "end", "subject"} <= found.keys() else None


def _records(text: str) -> list[ProposedClass] | None:
    """Comma- or tab-separated records with a recognisable header row."""
    sample = text.split("\n", 1)[0]
    delimiter = "\t" if "\t" in sample else ","
    rows = [
        r
        for r in csv.reader(io.StringIO(text), delimiter=delimiter)
        if any(c.strip() for c in r)
    ]
    if len(rows) < 2:
        return None
    cols = _header_map(rows[0])
    if cols is None:
        return None
    out = []
    for r in rows[1:]:

        def cell(key: str, r: list[str] = r) -> str:
            return r[cols[key]].strip() if key in cols and cols[key] < len(r) else ""

        day = day_alone(cell("day"))
        rng = find_ranges(f"{cell('start')} - {cell('end')}")
        if day is None or len(rng) != 1:
            continue
        subject = cell("subject") or None
        room = cell("classroom") or None
        c = ProposedClass(day, rng[0].start, rng[0].end, subject, room)
        if rng[0].inferred:
            c.flags.add("time_inferred")
        if not subject:
            c.flags.add("subject_missing")
        if not room:
            c.flags.add("classroom_missing")
        out.append(c)
    return out


# One meeting in a scheduling-system export, such as
# "SCH-THU-11:10-AM-1:10-PM_B2-104": day, start, end, then the venue.
_MEETING = re.compile(
    r"(?<![A-Za-z])(mon|tue|wed|thu|fri|sat|sun)[a-z]*-"
    r"(\d{1,2}[:.]\d{2})-?(am|pm)?-(\d{1,2}[:.]\d{2})-?(am|pm)?"
    r"(?:_([A-Za-z0-9][A-Za-z0-9 -]*))?",
    re.IGNORECASE,
)
_COURSE_HEADERS = ("course", "course name", "course title", "subject", "title")


def _meetings(cell: str) -> list[tuple[int, int, int, bool, str | None]]:
    out = []
    for m in _MEETING.finditer(cell):
        day, t1, ap1, t2, ap2, venue = m.groups()
        rng = find_ranges(f"{t1} {ap1 or ''} - {t2} {ap2 or ''}")
        if len(rng) == 1:
            room = venue.strip() if venue else None
            out.append(
                (day_alone(day), rng[0].start, rng[0].end, rng[0].inferred, room)
            )
    return out


def _schedule_records(text: str) -> list[ProposedClass] | None:
    """Rows copied from a scheduling export: one column lists each course's
    meetings. The course name comes from a column headed Course or Subject."""
    sample = text.split("\n", 1)[0]
    delimiter = "\t" if "\t" in sample else ","
    rows = [
        r
        for r in csv.reader(io.StringIO(text), delimiter=delimiter)
        if any(c.strip() for c in r)
    ]
    with_meetings = [r for r in rows if any(_meetings(c) for c in r)]
    if not with_meetings or len(with_meetings) < 0.5 * len(rows) - 1:
        return None
    header = (
        [h.strip().lower() for h in rows[0]] if rows[0] not in with_meetings else []
    )
    subject_col = next((header.index(h) for h in _COURSE_HEADERS if h in header), None)
    room_col = next((header.index(h) for h in ("venue", "room") if h in header), None)
    out = []
    for r in with_meetings:
        subject = r[subject_col].strip() if subject_col is not None else ""
        for cell in r:
            for day, start, end, inferred, room in _meetings(cell):
                if room is None and room_col is not None and room_col < len(r):
                    room = r[room_col].strip() or None
                c = ProposedClass(day, start, end, subject or None, room)
                if inferred:
                    c.flags.add("time_inferred")
                if not subject:
                    c.flags.add("subject_missing")
                if not room:
                    c.flags.add("classroom_missing")
                out.append(c)
    return out


def extract_text(text: str) -> Proposal:
    if len(text) > MAX_CHARS:
        raise ValueError("pasted text is longer than 20,000 characters")
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace(" ", " ")
    words = len(re.findall(r"\w+", text))
    records = _records(text) or _schedule_records(text)
    if records:
        return Proposal("table_export", records, words)
    m = _matrix(text)
    if m and (slots := from_slot_matrix(m)):
        return Proposal("grid_days_as_rows", slots, words)
    if m and (got := _grid_from_matrix(m)):
        grid, layout = got
        classes = interpret(grid)
        if classes:
            return Proposal(layout, classes, words)
    classes = parse_lines([(line, 1.0) for line in text.split("\n")])
    if classes:
        return Proposal("list", classes, words)
    return Proposal("not_recognised", [], words)
