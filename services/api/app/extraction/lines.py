"""Reading timetables written as lines of text (Task 027b).

Covers messages and app lists: a day heading followed by one class per
line ("9:00-9:50 Data Structures - LH-101"), a day at the start of a line
("Mon: Physics 9-10 (Room 7), Chemistry 10-11"), and app cards where the
time, subject and room sit on separate lines.
"""

import re
from itertools import pairwise

from app.extraction.cells import is_batch_split, is_classroom, split_line
from app.extraction.clock import day_alone, day_prefix, find_ranges
from app.extraction.grid import LOW_CONFIDENCE
from app.extraction.model import ProposedClass


def _chunks(text: str) -> list[str]:
    """Split "A 8-9 (C-1), B 9-10 (C-2)" into one piece per time range.
    A piece without a range ("A-312" after a comma) belongs to the one
    before it."""
    pieces: list[str] = []
    for part in re.split(r"[;,]", text):
        if find_ranges(part) or not pieces:
            pieces.append(part)
        else:
            pieces[-1] += "," + part
    out = []
    for piece in pieces:
        ranges = find_ranges(piece)
        if len(ranges) <= 1:
            out.append(piece)
            continue
        cuts = [0] + [r.span[0] for r in ranges[1:]] + [len(piece)]
        out.extend(piece[a:b] for a, b in pairwise(cuts))
    return out


def _flag(c: ProposedClass) -> ProposedClass:
    if not c.subject:
        c.flags.add("subject_missing")
    if not c.classroom:
        c.flags.add("classroom_missing")
    if is_batch_split(c.subject):
        c.flags.add("batch_split")
    return c


def parse_lines(lines: list[tuple[str, float]]) -> list[ProposedClass]:
    """`lines` are (text, OCR confidence) in reading order."""
    out: list[ProposedClass] = []
    day: int | None = None
    pending: ProposedClass | None = None  # a time seen; subject and room may follow
    for raw, conf in lines:
        text = raw.strip()
        if not text:
            pending = None
            continue
        if (d := day_alone(text)) is not None:
            day, pending = d, None
            continue
        if prefixed := day_prefix(text):
            day, text = prefixed
            pending = None
            if not text:
                continue
        if day is None:
            continue
        if not find_ranges(text):
            if pending is not None:
                if pending.subject is None and not is_classroom(text):
                    pending.subject = split_line(text)[0]
                elif pending.classroom is None and is_classroom(text):
                    pending.classroom = re.sub(
                        r"(?i)^(room|rm\.?)\s+", "", text
                    ).strip()
                if conf < LOW_CONFIDENCE:
                    pending.flags.add("low_confidence")
            continue
        for piece in _chunks(text):
            ranges = find_ranges(piece)
            if not ranges:
                continue
            r = ranges[0]
            label = (piece[: r.span[0]] + " " + piece[r.span[1] :]).strip()
            subject, room = split_line(label) if label else (None, None)
            c = ProposedClass(day, r.start, r.end, subject, room)
            if r.inferred:
                c.flags.add("time_inferred")
            if conf < LOW_CONFIDENCE:
                c.flags.add("low_confidence")
            out.append(c)
            pending = c
    return [_flag(c) for c in out]
