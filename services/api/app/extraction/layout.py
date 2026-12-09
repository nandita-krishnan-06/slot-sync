"""Finding the timetable in OCR output (Task 027b, decision D7).

OCR returns phrases with boxes. This module decides the layout:

- a grid with days down the side and time ranges across the top,
- the same grid turned sideways (days across the top), handled by swapping
  x and y and reusing the same code,
- or a list, where days are headings and times start each class.

In a grid, a merged cell (a lab over three periods) is found from the ruled
lines: no line between two columns inside a row means one cell spans both.
Without ruled lines, a phrase wider than its column marks a merge, and the
class is flagged for the student to check (decision D6).
"""

import re
import statistics
from itertools import pairwise

import cv2
import numpy as np

from app.extraction.cells import is_classroom
from app.extraction.clock import day_alone, find_ranges, single_range
from app.extraction.grid import Cell, Grid, interpret
from app.extraction.lines import parse_lines
from app.extraction.model import Phrase, Proposal

_SKIP = re.compile(
    r"^(lunch|break|recess|short break|tea break|[a-z]|\W+)$", re.IGNORECASE
)
_CODE = re.compile(r"^[A-Z]{2,4}\s?\d{3}[A-Z]?$")


def _swap(phrases: list[Phrase]) -> list[Phrase]:
    return [Phrase(p.text, p.y0, p.x0, p.y1, p.x1, p.conf) for p in phrases]


def _words(phrases: list[Phrase]) -> int:
    return sum(len(re.findall(r"\w+", p.text)) for p in phrases)


def _text_lines(phrases: list[Phrase]) -> list[tuple[str, float]]:
    """Phrases grouped into lines of text, top to bottom."""
    rows: list[list[Phrase]] = []
    for p in sorted(phrases, key=lambda p: p.cy):
        for row in rows:
            ref = row[0]
            if abs(ref.cy - p.cy) < 0.5 * max(ref.h, p.h):
                row.append(p)
                break
        else:
            rows.append([p])
    out = []
    for row in rows:
        row.sort(key=lambda p: p.x0)
        out.append((" ".join(p.text for p in row), min(p.conf for p in row)))
    return out


def _vertical_rules(rgb: np.ndarray, pitch: float) -> np.ndarray:
    """A mask of the image's vertical ruled lines."""
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    bw = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 25, 10
    )
    k = max(15, int(pitch * 0.5))
    return cv2.morphologyEx(
        bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, k))
    )


def _has_rule(mask: np.ndarray, x: float, half: float, y0: float, y1: float) -> bool:
    h, w = mask.shape
    a, b = max(0, int(x - half)), min(w, int(x + half) + 1)
    top, bottom = max(0, int(y0)), min(h, int(y1))
    if b <= a or bottom - top < 4:
        return False
    coverage = (mask[top:bottom, a:b] > 0).sum(axis=0).max() / (bottom - top)
    return coverage > 0.6


def _columns(phrases, header_bottom, header_top, label_right):
    """Time columns from the header: phrases stacked in one column ("9:00 AM",
    "to", "9:55 AM") are read together."""
    cands = [
        p
        for p in phrases
        if header_top < p.cy < header_bottom and p.x0 >= label_right - 2
    ]
    timed = [p for p in cands if re.search(r"\d", p.text)]
    if not timed:
        return []
    typical = statistics.median(p.w for p in timed)
    cands = [p for p in cands if p.w < 2.5 * typical and not day_alone(p.text)]
    groups: list[list[Phrase]] = []
    for p in sorted(cands, key=lambda p: p.x0):
        for g in groups:
            gx0, gx1 = min(q.x0 for q in g), max(q.x1 for q in g)
            if p.x0 < gx1 - 2 and p.x1 > gx0 + 2:
                g.append(p)
                break
        else:
            groups.append([p])
    cols = []
    for g in groups:
        rng = single_range(" ".join(q.text for q in sorted(g, key=lambda q: q.cy)))
        if rng:
            x0, x1 = min(q.x0 for q in g), max(q.x1 for q in g)
            cols.append(((x0 + x1) / 2, rng))
    return sorted(cols, key=lambda c: c[0])


def _grid(
    phrases: list[Phrase], mask: np.ndarray, days: list[Phrase], swapped: bool
) -> Grid | None:
    # one label per weekday: the leftmost, which is the row label
    labels: dict[int, Phrase] = {}
    for p in sorted(days, key=lambda p: p.x0):
        labels.setdefault(day_alone(p.text), p)
    rows = sorted(labels.items(), key=lambda kv: kv[1].cy)
    if len(rows) < 2:
        return None
    centers = [p.cy for _, p in rows]
    pitch = statistics.median(b - a for a, b in pairwise(centers))
    label_right = max(p.x1 for _, p in rows)
    band_top = centers[0] - pitch / 2
    cols = _columns(phrases, band_top, band_top - 3 * pitch, label_right)
    if len(cols) < 2:
        return None
    xs = [c[0] for c in cols]
    bounds = [xs[0] - (xs[1] - xs[0]) / 2]
    bounds += [(a + b) / 2 for a, b in pairwise(xs)]
    bounds += [xs[-1] + (xs[-1] - xs[-2]) / 2]
    spacing = [b - a for a, b in pairwise(bounds)]
    edges = [band_top] + [(a + b) / 2 for a, b in pairwise(centers)]
    edges += [centers[-1] + pitch / 2]

    # where the grid has ruled lines between columns, inside each row
    def rule(r: int, i: int) -> bool:
        y0, y1 = edges[r], edges[r + 1]
        pad = (y1 - y0) * 0.15
        return _has_rule(
            mask,
            bounds[i + 1],
            0.35 * min(spacing[i], spacing[i + 1]),
            y0 + pad,
            y1 - pad,
        )

    rules = [[rule(r, i) for i in range(len(cols) - 1)] for r in range(len(rows))]
    ruled = sum(map(sum, rules)) >= 0.5 * len(rows) * (len(cols) - 1)

    grid = Grid([c[1] for c in cols], [])
    legend_phrases = []
    per_row: list[list[tuple[Phrase, int, int, bool]]] = [[] for _ in rows]
    for p in phrases:
        if p.cy > edges[-1]:
            legend_phrases.append(p)
            continue
        if (
            p.cy < band_top
            or p.x1 <= label_right
            or day_alone(p.text)
            or _SKIP.match(p.text.strip())
        ):
            continue
        r = next(i for i in range(len(rows)) if edges[i] <= p.cy <= edges[i + 1])
        c = min(range(len(cols)), key=lambda i: abs(xs[i] - p.cx))
        if not (bounds[0] - spacing[0] / 2 <= p.cx <= bounds[-1] + spacing[-1] / 2):
            continue
        first = last = c
        uncertain = False
        if ruled:
            while first > 0 and not rules[r][first - 1]:
                first -= 1
            while last < len(cols) - 1 and not rules[r][last]:
                last += 1
        else:
            # no lines: a phrase reaching well into a neighbour column spans it
            for i in range(len(cols)):
                overlap = min(p.x1, bounds[i + 1]) - max(p.x0, bounds[i])
                if i != c and overlap > 0.35 * spacing[i]:
                    first, last = min(first, i), max(last, i)
                    uncertain = True
        per_row[r].append((p, first, last, uncertain))

    for r, (weekday, _label) in enumerate(rows):
        cells: dict[tuple[int, int], Cell] = {}
        extent: dict[tuple[int, int], list[Phrase]] = {}
        # reading order inside a cell is top to bottom on the original page
        for p, first, last, uncertain in sorted(
            per_row[r], key=lambda t: t[0].cx if swapped else t[0].cy
        ):
            key = (first, last)
            if key not in cells:
                cells[key] = Cell([], first, last, 1.0, False)
            cell = cells[key]
            cell.lines.append(p.text)
            cell.conf = min(cell.conf, p.conf)
            cell.span_uncertain |= uncertain
            extent.setdefault(key, []).append(p)
        if ruled:
            # A merged cell holds one centred block of text. Text off centre,
            # or two blocks side by side, means a faint or missing line may
            # have joined two separate cells.
            for (first, last), ps in extent.items():
                if last > first:
                    text_mid = (min(q.x0 for q in ps) + max(q.x1 for q in ps)) / 2
                    span_mid = (bounds[first] + bounds[last + 1]) / 2
                    width = (bounds[last + 1] - bounds[first]) / (last - first + 1)
                    side_by_side = any(
                        a.x1 < b.x0 or b.x1 < a.x0 for a in ps for b in ps
                    )
                    if side_by_side or abs(text_mid - span_mid) > 0.25 * width:
                        cells[(first, last)].span_uncertain = True
        grid.rows.append((weekday, list(cells.values())))

    grid.legend = _legend(legend_phrases)
    return grid


def _legend(phrases: list[Phrase]) -> dict[str, tuple[str | None, str | None]]:
    """Rows under the grid that start with a course code: code -> (name, room)."""
    legend = {}
    for text, _conf in _text_lines(phrases):
        parts = text.split(" ", 1)
        code = parts[0].upper()
        if len(parts) < 2 or not _CODE.match(code):
            continue
        tokens = parts[1].split()
        room = tokens[-1] if tokens and is_classroom(tokens[-1]) else None
        legend[code] = (parts[1], room)
    return legend


def _is_list(days: list[Phrase], times: list[Phrase]) -> bool:
    """Days are headings with their classes' times under each one. A grid
    has its times above the first day instead, and a table of period
    timings under the grid puts every time after the last day."""
    ys = sorted({p.cy for p in days})
    sections = zip(ys, ys[1:] + [float("inf")], strict=True)
    with_times = sum(1 for a, b in sections if any(a < t.cy < b for t in times))
    return with_times >= min(2, len(ys))


def from_phrases(phrases: list[Phrase], rgb: np.ndarray) -> Proposal:
    words = _words(phrases)
    days = [p for p in phrases if day_alone(p.text)]
    if len(days) < 1:
        return Proposal("not_recognised", [], words)
    across = statistics.pstdev([p.cx for p in days]) if len(days) > 1 else 0.0
    down = statistics.pstdev([p.cy for p in days]) if len(days) > 1 else 1.0
    times = [p for p in phrases if find_ranges(p.text)]
    if down >= across and _is_list(days, times):
        classes = parse_lines(_text_lines(phrases))
        return Proposal("list", classes, words)
    if down >= across:
        layout, ph, mask_img = "grid_days_as_rows", phrases, rgb
    else:
        layout, ph = "grid_days_as_columns", _swap(phrases)
        mask_img = np.ascontiguousarray(np.transpose(rgb, (1, 0, 2)))
        days = [p for p in ph if day_alone(p.text)]
    centers = sorted(p.cy for p in days)
    pitch = statistics.median([b - a for a, b in pairwise(centers)] or [50])
    grid = _grid(
        ph, _vertical_rules(mask_img, pitch), days, layout == "grid_days_as_columns"
    )
    if grid is None:
        # Not a grid we can read. Reading the page as a list instead would
        # turn stray times (a period-timing table, an hour scale) into
        # classes, so report it as not recognised (decision D7).
        return Proposal("not_recognised", [], words)
    return Proposal(layout, interpret(grid), words)
