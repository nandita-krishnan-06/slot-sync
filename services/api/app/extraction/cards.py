"""Timetables whose cells carry their own times (real samples, Task 027).

Student portals often print every class as a small card under its day:

    BIO F311 - L1
    RECOMBINANT DNA TECH
    Lecture
    09:00 - 09:50
    NEW ACADEMIC BUILDING 6105

The hour labels down the side are then only a guide, and the time printed in
the card is the class's real time. This reader handles days across the top:
it takes each day's column, uses the time ranges as anchors, and splits the
lines between two anchors at the widest gap. Lines above an anchor are the
subject, lines below it the classroom.
"""

import re
import statistics
from itertools import pairwise

import numpy as np

from app.extraction.clock import day_alone, near_miss, single_range
from app.extraction.grid import LOW_CONFIDENCE
from app.extraction.model import Phrase, ProposedClass

_KIND = re.compile(
    r"^(lecture|lec|tutorial|tut|laboratory|lab|practical|seminar|class)$",
    re.IGNORECASE,
)
_PLACE = re.compile(r"^(?:location|venue|room|rm)\s*[:.-]\s*", re.IGNORECASE)
_DATE = re.compile(r"^\d{1,2}\s*[A-Za-z]{3,9}$|^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$")
MIN_CARDS = 3
MIN_CARD_SHARE = 0.8  # of the text under the days, or the layout is not cards


def _lines(phrases: list[Phrase]) -> list[list[Phrase]]:
    rows: list[list[Phrase]] = []
    for p in sorted(phrases, key=lambda p: p.cy):
        if rows and abs(rows[-1][0].cy - p.cy) < 0.5 * max(rows[-1][0].h, p.h):
            rows[-1].append(p)
        else:
            rows.append([p])
    return [sorted(r, key=lambda p: p.x0) for r in rows]


def _is_kind(text: str) -> bool:
    """'Lecture', 'Tutorial' and the like, allowing one misread letter."""
    word = text.strip().lower()
    if _KIND.match(word):
        return True
    return len(word) >= 6 and any(
        near_miss(word, k) for k in ("lecture", "tutorial", "laboratory", "practical")
    )


def _mid(line: list[Phrase]) -> float:
    return statistics.mean(p.cy for p in line)


def _separator(rows: np.ndarray, background: np.ndarray) -> float:
    """How much a band of pixel rows looks like a cell border: a row of one
    even colour (not text) that differs from the cells' background, such as
    a white line between shaded cells or a dark rule between white ones."""
    best = 0.0
    for row in rows:
        if row.size == 0 or row.std(axis=0).max() > 30:
            continue  # text crosses this row
        best = max(best, float(np.linalg.norm(row.mean(axis=0) - background)))
    return round(best / 20)  # coarse, so near-equal borders fall back to gaps


def _text(line: list[Phrase]) -> str:
    return " ".join(p.text for p in line).strip()


def _card(
    weekday: int, above: list[list[Phrase]], anchor: list[Phrase], below
) -> ProposedClass:
    rng = single_range(_text(anchor))
    above_text = [_text(line) for line in above]
    if above_text and _is_kind(above_text[-1]):
        above_text = above_text[:-1]  # "Lecture": the kind of class, not its name
    subject = " ".join(above_text).strip() or None
    room = " ".join(_text(line) for line in below).strip()
    room = _PLACE.sub("", room).strip() or None
    flags: set[str] = set()
    conf = min(p.conf for line in [*above, anchor, *below] for p in line)
    if conf < LOW_CONFIDENCE:
        flags.add("low_confidence")
    if rng.inferred:
        flags.add("time_inferred")
    if not subject:
        flags.add("subject_missing")
    if not room:
        flags.add("classroom_missing")
    return ProposedClass(weekday, rng.start, rng.end, subject, room, flags)


def from_cards(
    phrases: list[Phrase], days: list[Phrase], rgb: np.ndarray
) -> list[ProposedClass] | None:
    """Classes when the page is day columns of time-stamped cards, else None."""
    header: dict[int, Phrase] = {}
    for p in sorted(days, key=lambda p: p.cy):
        header.setdefault(day_alone(p.text), p)
    if len(header) < 2:
        return None
    heads = sorted(header.items(), key=lambda kv: kv[1].cx)
    xs = [p.cx for _, p in heads]
    if any(b <= a for a, b in pairwise(xs)):
        return None
    gap = statistics.median(b - a for a, b in pairwise(xs))
    # A day label OCR could not read ("F!" for Fri) still heads a column
    # when it sits on the header line where the next day belongs. Its
    # classes are flagged, because the day is a guess.
    line = statistics.median(p.cy for _, p in heads)
    tall = statistics.median(p.h for _, p in heads)
    others = [
        p for p in phrases if abs(p.cy - line) < tall / 2 and not day_alone(p.text)
    ]
    guessed: set[int] = set()
    for step in (1, -1):
        weekday, x = (heads[-1][0], xs[-1]) if step == 1 else (heads[0][0], xs[0])
        while 1 <= weekday + step <= 7:
            hit = [p for p in others if abs(p.cx - (x + step * gap)) < 0.3 * gap]
            if not hit:
                break
            weekday, x = weekday + step, x + step * gap
            heads.insert(len(heads) if step == 1 else 0, (weekday, hit[0]))
            guessed.add(weekday)
    xs = [p.cx for _, p in heads]
    bounds = [
        xs[0] - gap / 2,
        *((a + b) / 2 for a, b in pairwise(xs)),
        xs[-1] + gap / 2,
    ]
    top = max(p.y1 for _, p in heads)

    body = [
        p
        for p in phrases
        if p.cy > top
        and bounds[0] <= p.cx <= bounds[-1]
        and not day_alone(p.text)
        and not (p.cy < top + 3 * p.h and _DATE.match(p.text.strip()))
    ]
    classes: list[ProposedClass] = []
    used = 0
    for i, (weekday, _head) in enumerate(heads):
        column = [p for p in body if bounds[i] <= p.cx < bounds[i + 1]]
        lines = _lines(column)
        anchors = [k for k, line in enumerate(lines) if single_range(_text(line))]
        if not anchors:
            continue
        # where one card ends and the next begins: the widest gap between
        # two anchors
        cuts = []
        x0 = int(bounds[i] + 0.1 * (bounds[i + 1] - bounds[i]))
        x1 = int(bounds[i + 1] - 0.1 * (bounds[i + 1] - bounds[i]))
        strip = rgb[:, max(0, x0) : max(x0 + 1, x1)].astype(np.float32)
        background = np.median(strip.mean(axis=1), axis=0)
        for a, b in pairwise(anchors):
            gaps = [
                (
                    _separator(
                        strip[int(_mid(lines[k])) : int(_mid(lines[k + 1])) + 1],
                        background,
                    ),
                    lines[k + 1][0].y0 - lines[k][0].y1,
                    k,
                )
                for k in range(a, b)
            ]
            cuts.append(max(gaps)[2])
        step = statistics.median(
            [lines[k + 1][0].y0 - lines[k][0].y1 for k in range(len(lines) - 1)] or [0]
        )
        starts = [0, *(c + 1 for c in cuts)]
        ends = [*cuts, len(lines) - 1]
        for n, anchor in enumerate(anchors):
            lo, hi = starts[n], ends[n]
            # stop at a wide gap before the first card and after the last
            while lo < anchor and lines[lo + 1][0].y0 - lines[lo][0].y1 > 3 * max(
                step, 1
            ):
                lo += 1
            while hi > anchor and lines[hi][0].y0 - lines[hi - 1][0].y1 > 3 * max(
                step, 1
            ):
                hi -= 1
            card = lines[lo : hi + 1]
            used += sum(len(line) for line in card)
            k = anchor - lo
            got = _card(weekday, card[:k], card[k], card[k + 1 :])
            if weekday in guessed:
                got.flags.add("low_confidence")
            classes.append(got)
    if len(classes) < MIN_CARDS or used < MIN_CARD_SHARE * len(body):
        return None
    return classes
