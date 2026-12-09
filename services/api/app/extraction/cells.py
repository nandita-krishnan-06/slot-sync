"""Splitting one class's text into subject and classroom (Task 027b).

A timetable cell can read "CS201 / LH-101" on two lines, "CS201 (LH-101)",
"Operating Systems Room 204", "DS (L) F-21" or "Machine Learning / R-401 /
(PKS)" with faculty initials. The rules below cover the layouts in the
milestone 10 plan (decision D7); anything they misread stays visible and
editable in review.
"""

import re

# A classroom: hyphenated codes (LH-101, CSL-2, SEM-HALL, A-312), or a
# number or code after "Room", "Rm", "in" or inside brackets.
_ROOM_CODE = r"[A-Z][A-Z0-9]{0,6}-[A-Z0-9]{1,6}"
_ROOM_WORDED = r"(?:room|rm\.?|in|venue:?)\s+([A-Z0-9][A-Z0-9-]{0,9})"
_TRAILING_ROOM = re.compile(
    rf"(?:\(\s*({_ROOM_CODE}|[A-Z]{{0,6}}\s?\d{{1,4}}[A-Z]?)\s*\)"  # (LH-101), (C101), (Lab 2)
    rf"|\b{_ROOM_WORDED}"  # Room 204, in C-102
    rf"|(?<![\w-])({_ROOM_CODE})"  # LH-101
    rf"|/\s*({_ROOM_CODE}|[A-Z]{{0,4}}\d{{1,4}}[A-Z]?))"  # Maths/R12
    r"\s*$",
    re.IGNORECASE,
)
_WHOLE_ROOM = re.compile(
    rf"^(?:{_ROOM_CODE}|{_ROOM_WORDED}|\d{{1,4}}[A-Z]?)$", re.IGNORECASE
)
# Faculty initials in brackets, "(PKS)", and lecture or tutorial markers kept
# with the subject, "DS (L)".
_INITIALS = re.compile(r"^\(\s*[A-Z]{2,5}(?:\s*[,/]\s*[A-Z]{2,5})*\s*\)$")
_BATCH = re.compile(r"\b(?:B\d|batch\s*\d|G\d|group\s*\d)\s*:", re.IGNORECASE)
_EDGE_PUNCT = " \t-–—,;:|/"
_BREAK = re.compile(
    r"^(lunch|lunch break|break|recess|short break|tea break|free|library)$",
    re.IGNORECASE,
)


def _tidy(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip(_EDGE_PUNCT + " ")


def _room_of(match: re.Match) -> str:
    return next(g for g in match.groups() if g)


def is_break(text: str | None) -> bool:
    """'LUNCH' or 'Break' in a cell is not a class."""
    return bool(text) and bool(_BREAK.match(text.strip()))


def is_classroom(text: str) -> bool:
    return bool(_WHOLE_ROOM.match(text.strip()))


def split_line(text: str) -> tuple[str | None, str | None]:
    """'Data Structures - LH-101' -> ('Data Structures', 'LH-101')."""
    text = _tidy(text)
    m = _TRAILING_ROOM.search(text)
    if m:
        subject = _tidy(text[: m.start()])
        if subject:
            room = _room_of(m)
            if re.match(r"(?i)^room\b", m.group(0).strip()):
                room = _tidy(m.group(0))  # keep "Room 204" as written
            return subject, room
    return (text or None), None


def split_cell(lines: list[str]) -> tuple[str | None, str | None]:
    """Subject and classroom from a cell's lines, top to bottom."""
    lines = [_tidy(t) for t in lines]
    lines = [t for t in lines if t and not _INITIALS.match(t)]
    if not lines:
        return None, None
    if len(lines) == 1:
        return split_line(lines[0])
    rooms = [i for i, t in enumerate(lines) if i > 0 and is_classroom(t)]
    if rooms:
        room = lines[rooms[-1]]
        rest = [t for i, t in enumerate(lines) if i != rooms[-1]]
        return " ".join(rest), room
    subject, room = split_line(" ".join(lines))
    return subject, room


_GROUP = re.compile(r"\b(?:B|G|batch\s*|group\s*)(\d)\b", re.IGNORECASE)
_CHOICE = re.compile(r"(?:^|\s)1\.\s.*\s2\.\s")


def is_batch_split(subject: str | None) -> bool:
    """'B1: DS LAB / B2: OOP LAB' or 'CN(G2) ... /DAA(G1)' names two batches,
    and '1. DSE-FINANCE 2. DSE-MARKETING' offers a choice: the student keeps
    theirs."""
    if not subject:
        return False
    if _BATCH.search(subject) and "/" in subject:
        return True
    if len({m.group(1) for m in _GROUP.finditer(subject)}) >= 2:
        return True
    return bool(_CHOICE.search(" " + subject))


def looks_like_lab(subject: str | None) -> bool:
    return bool(subject) and bool(
        re.search(r"\b(lab|laboratory|practical|workshop)\b", subject, re.IGNORECASE)
    )
