"""Slot timetables (real samples, Task 027).

Some universities print one master grid of slot codes (D1, TB2, L31) with
separate timing rows for each kind of class, and mark the slots a student
registered for with the course in the cell:

    THEORY  Start | 08:00 | 09:00 | ...
            End   | 08:50 | 09:50 | ...
    LAB     Start | 08:00 | 08:51 | ...
            End   | 08:50 | 09:40 | ...
    MON THEORY    | A1-BEEE309L-TH-TT201-ALL | D1 | ...
        LAB       | L1 | L2 | ...

Only cells naming a course are classes; bare slot codes are not. A cell
takes its times from the timing rows of its own kind (theory or lab), so
"L33" in a lab row uses the lab timings even though it sits under a theory
time. The reader is used only when the page has that shape.
"""

import re
import statistics
from itertools import pairwise

from app.extraction.clock import day_alone
from app.extraction.grid import LOW_CONFIDENCE
from app.extraction.model import Phrase, ProposedClass

_START = re.compile(r"^start$", re.IGNORECASE)
_END = re.compile(r"^end$", re.IGNORECASE)
_KIND = re.compile(r"^(theory|lab|tutorial|practical)$", re.IGNORECASE)
_HHMM = re.compile(r"^([01]?\d|2[0-3])[:.]([0-5]\d)$")
# SLOT-COURSE-TYPE-VENUE[-ALL], for example A1-BEEE309L-TH-TT201-ALL
_REGISTERED = re.compile(
    r"^(?P<slot>[A-Z]{1,3}\d{1,2})-(?P<course>[A-Z]{2,5}\d{2,4}[A-Z]?)-"
    r"(?P<kind>[A-Z]{2,4})-(?P<venue>[A-Z0-9]+?)(?:-ALL)?$"
)


_KINDS = ("theory", "lab", "tutorial", "practical")


def _kind(text: str) -> str | None:
    """THEORY or LAB, also when a screenshot cut off its first or last
    letters ("HEORY" at the left edge of a cropped page)."""
    t = text.strip().lower()
    if t in _KINDS:
        return t
    if len(t) >= 4:
        for kind in _KINDS:
            if kind.endswith(t) or kind.startswith(t):
                return kind
    return None


def _end_row(phrases: list[Phrase], start: Phrase, below: float) -> Phrase | None:
    """The End label under a Start label, or, where OCR misread the word
    ("ud" for "End"), a stand-in at the first row of times under it."""
    ends = [
        p for p in phrases if _END.match(p.text.strip()) and start.cy < p.cy < below
    ]
    if ends:
        return min(ends, key=lambda p: p.cy)
    times = [
        p
        for p in phrases
        if _HHMM.match(p.text.strip())
        and p.x0 > start.x1
        and start.cy + 0.6 * start.h < p.cy < below
    ]
    if len(times) < 3:
        return None
    top = min(times, key=lambda p: p.cy)
    row = [p for p in times if abs(p.cy - top.cy) < 0.6 * top.h]
    if len(row) < 3:
        return None
    y = statistics.median(p.cy for p in row)
    half = start.h / 2
    return Phrase("End", start.x0, y - half, start.x1, y + half, start.conf)


def _registered(text: str) -> re.Match[str] | None:
    """A registered-course cell, forgiving OCR's stray dashes: a dash read
    twice ("--HTH") or a last line pushed into the next row ("...-TT247A-")."""
    joined = re.sub(r"-{2,}", "-", re.sub(r"\s+", "", text).upper()).strip("-")
    return _REGISTERED.match(joined)


def _minutes(text: str) -> int | None:
    m = _HHMM.match(text.strip())
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def _row(phrases: list[Phrase], label: Phrase) -> list[Phrase]:
    return [
        p
        for p in phrases
        if p.x0 > label.x1 and abs(p.cy - label.cy) < 0.6 * label.h and p is not label
    ]


def _nearest(items: list[Phrase], x: float, reach: float) -> Phrase | None:
    best = min(items, key=lambda p: abs(p.cx - x), default=None)
    return best if best is not None and abs(best.cx - x) <= reach else None


def from_slots(phrases: list[Phrase]) -> list[ProposedClass] | None:
    starts = sorted(
        (p for p in phrases if _START.match(p.text.strip())), key=lambda p: p.cy
    )
    if len(starts) < 2:
        return None
    pairs: list[tuple[Phrase, Phrase]] = []
    for s, after in zip(starts, starts[1:] + [None], strict=True):
        below = after.cy if after else s.cy + 4 * s.h
        e = _end_row(phrases, s, below)
        if e is None:
            return None
        pairs.append((s, e))
    ends = [e for _s, e in pairs]
    labels_right = max(p.x1 for p in starts + ends)
    kinds = [p for p in phrases if _kind(p.text)]
    header_bottom = max(p.y1 for p in ends)

    # timing rows: each Start with the End under it, named by the kind label
    # beside them (THEORY, LAB)
    timing: dict[str, tuple[Phrase, Phrase]] = {}
    for s, e in pairs:
        side = [k for k in kinds if k.x1 <= s.x0 and k.cy <= header_bottom]
        if not side:
            return None
        mid = (s.cy + e.cy) / 2
        kind = _kind(min(side, key=lambda k: abs(k.cy - mid)).text)
        assert kind is not None
        timing.setdefault(kind, (s, e))
    if len(timing) < 2:
        return None

    # columns: every position that holds a time in any Start row (a theory
    # row may leave a slot empty, "-", where the lab row has one)
    row_xs = [sorted(p.cx for p in _row(phrases, s)) for s, _e in timing.values()]
    widest = max(row_xs, key=len)
    if len(widest) < 3:
        return None
    reach = 0.45 * statistics.median(b - a for a, b in pairwise(widest))
    xs: list[float] = []
    for x in sorted(x for r in row_xs for x in r):
        if not xs or x - xs[-1] > reach:
            xs.append(x)

    times: dict[str, list[tuple[int, int, bool] | None]] = {}
    for kind, (s, e) in timing.items():
        srow, erow = _row(phrases, s), _row(phrases, e)
        found = []
        for x in xs:
            a, b = _nearest(srow, x, reach), _nearest(erow, x, reach)
            sa = _minutes(a.text) if a else None
            eb = _minutes(b.text) if b else None
            found.append((sa, eb))
        lengths = [b - a for a, b in found if a is not None and b is not None and b > a]
        if not lengths:
            return None
        usual = statistics.median(lengths)
        out: list[tuple[int, int, bool] | None] = []
        for a, b in found:
            if a is None:
                out.append(None)
            elif b is not None and 0 < b - a <= 2 * usual:
                out.append((a, b, False))
            else:
                # an end time misread by OCR ("05:50" for "09:50"): use the
                # usual length and ask the student to check it
                out.append((a, a + int(usual), True))
        times[kind] = out

    # day rows, each with its kind sub-rows below the header
    days = sorted(
        (p for p in phrases if day_alone(p.text) and p.cy > header_bottom),
        key=lambda p: p.cy,
    )
    subrows = sorted(
        (k for k in kinds if k.cy > header_bottom and _kind(k.text) in times),
        key=lambda p: p.cy,
    )
    if len(days) < 2 or len(subrows) < 2:
        return None
    pitch = statistics.median(b.cy - a.cy for a, b in pairwise(subrows))
    edges = [subrows[0].cy - pitch / 2]
    edges += [(a.cy + b.cy) / 2 for a, b in pairwise(subrows)]
    edges += [subrows[-1].cy + pitch / 2]

    classes: list[ProposedClass] = []
    for n, sub in enumerate(subrows):
        top, bottom = edges[n], edges[n + 1]
        # the day whose label is nearest this sub-row, among those above or level
        day = min(days, key=lambda d: abs(d.cy - sub.cy))
        weekday = day_alone(day.text)
        band = [p for p in phrases if top <= p.cy < bottom and p.x0 > labels_right - 5]
        for col, x in enumerate(xs):
            cell = sorted(
                (p for p in band if abs(p.cx - x) <= reach), key=lambda p: p.cy
            )
            if not cell:
                continue
            # The table wraps cells at their dashes, so each line is one part;
            # joining with dashes survives a dash OCR moved or dropped.
            m = _registered("-".join(p.text for p in cell))
            slot = times[_kind(sub.text) or ""][col]
            if not m or slot is None:
                continue
            start, end, inferred = slot
            flags: set[str] = set()
            if inferred:
                flags.add("time_inferred")
            if min(p.conf for p in cell) < LOW_CONFIDENCE:
                flags.add("low_confidence")
            classes.append(
                ProposedClass(
                    weekday,
                    start,
                    end,
                    f"{m['course']}-{m['kind']}",
                    m["venue"],
                    flags,
                )
            )
    return classes or None


def _label(cell: str, pattern: re.Pattern) -> str | None:
    text = cell.strip()
    return text.lower() if pattern.match(text) else None


def _is_label(cell: str) -> bool:
    text = cell.strip()
    return bool(
        day_alone(text) is not None
        or _KIND.match(text)
        or _START.match(text)
        or _END.match(text)
    )


def from_slot_matrix(m: list[list[str]]) -> list[ProposedClass] | None:
    """The same slot grid, pasted as text (tab-separated cells).

    A web table copied to the clipboard drops cells that span rows, so
    "MON THEORY ..." is followed by "LAB ...", and "THEORY Start ..." by
    "End ...". Each row therefore names its day, kind and Start/End only when
    it changes; the cells after those labels line up column by column.
    """
    times: dict[str, dict[str, list[int | None]]] = {}
    data: list[tuple[int, str, list[str]]] = []
    day: int | None = None
    kind: str | None = None
    for row in m:
        cells = list(row)
        while cells and not cells[-1].strip():
            cells.pop()
        if not cells:
            continue
        i = 0
        # a browser may keep a spanned cell as an empty one instead
        while i + 1 < len(cells) and not cells[i].strip() and _is_label(cells[i + 1]):
            i += 1
        if (d := day_alone(cells[i])) is not None:
            day, i = d, i + 1
        if i < len(cells) and (k := _label(cells[i], _KIND)):
            kind, i = k, i + 1
        edge = None
        if i < len(cells) and (
            _START.match(cells[i].strip()) or _END.match(cells[i].strip())
        ):
            edge, i = cells[i].strip().lower(), i + 1
        if kind is None:
            return None
        values = cells[i:]
        if edge is not None:
            if day is not None:
                return None  # timing rows come before the days
            times.setdefault(kind, {})[edge] = [_minutes(v) for v in values]
        elif day is not None:
            data.append((day, kind, values))
    complete = {
        k: list(zip(v["start"], v["end"], strict=False))
        for k, v in times.items()
        if "start" in v and "end" in v
    }
    if len(complete) < 2 or len({d for d, _k, _v in data}) < 2:
        return None

    classes: list[ProposedClass] = []
    for weekday, kind, values in data:
        slots = complete.get(kind)
        if slots is None:
            continue
        for col, value in enumerate(values):
            m_ = _registered(value)
            if not m_ or col >= len(slots):
                continue
            start, end = slots[col]
            if start is None or end is None or end <= start:
                continue
            classes.append(
                ProposedClass(
                    weekday,
                    start,
                    end,
                    f"{m_['course']}-{m_['kind']}",
                    m_["venue"],
                    set(),
                )
            )
    return classes or None
