"""Reading days and time ranges the way students write them (Task 027b).

Timetables mix "09:00-09:50", "9.20 - 10.10", "2-4 pm", "11:00 AM – 12:30 PM"
and "8:00 to 8:50". Times are wall-clock minutes since local midnight, like
the milestone 9 class times (decision 072).
"""

import re
from dataclasses import dataclass

DAY_WORDS = {
    "mon": 1, "monday": 1, "tue": 2, "tues": 2, "tuesday": 2, "wed": 3, "wednesday": 3,
    "thu": 4, "thur": 4, "thurs": 4, "thus": 4, "thursday": 4, "fri": 5, "friday": 5,
    "sat": 6, "saturday": 6, "sun": 7, "sunday": 7,
}  # fmt: skip

# A day name alone, as a row or column label or a heading ("*Monday*", "MON:").
_DAY_ALONE = re.compile(r"^[\s*_#\-]*([A-Za-z]{3,9})\.?[\s*_:\-]*$")
# A day name at the start of a line, followed by the rest of the line.
_DAY_PREFIX = re.compile(r"^[\s*_#]*([A-Za-z]{3,9})\b\.?[\s*_]*(?::|-|–|—|,)?\s*(.*)$")

# "a"/"p" only count as am/pm when "m" follows or the word ends there, so
# "10.00-11.00 Physics" does not read the P of Physics as pm.
_TIME = r"(\d{1,2})(?:\s*[:.]\s*(\d{2}))?(?:\s*([ap])(?:\.?\s*m\b\.?|\b\.?))?"
_SEP = r"\s*([-–—~]+|\bto\b|\btill\b|\buntil\b)?\s*"
RANGE = re.compile(rf"(?<![\d:.])(?:{_TIME}){_SEP}(?:{_TIME})(?![\d:])", re.IGNORECASE)

# Classes run between these hours (decision D6 "unusual_time").
EARLIEST = 7 * 60
LATEST = 21 * 60


_FULL_DAYS = [
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
]  # fmt: skip


def near_miss(a: str, b: str) -> bool:
    """One letter missing, extra or different: OCR's "Thurday", "Wednsday"."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b, strict=True)) <= 1
    short, long_ = sorted((a, b), key=len)
    return any(long_[:i] + long_[i + 1 :] == short for i in range(len(long_)))


def day_word(word: str) -> int | None:
    """ISO weekday for a day name or abbreviation, tolerating one misread
    letter in a full name (abbreviations are too short to guess safely)."""
    word = word.lower()
    if word in DAY_WORDS:
        return DAY_WORDS[word]
    if len(word) >= 6:
        for i, name in enumerate(_FULL_DAYS):
            if near_miss(word, name):
                return i + 1
    return None


def day_alone(text: str) -> int | None:
    """ISO weekday if `text` is only a day name."""
    m = _DAY_ALONE.match(text)
    return day_word(m.group(1)) if m else None


def day_prefix(text: str) -> tuple[int, str] | None:
    """(weekday, rest) for lines like "Mon: Physics 9-10" or "Wed - Lab"."""
    m = _DAY_PREFIX.match(text)
    if m and m.group(1).lower() in DAY_WORDS:
        return DAY_WORDS[m.group(1).lower()], m.group(2)
    return None


@dataclass(frozen=True)
class TimeRange:
    start: int
    end: int
    inferred: bool  # am or pm was guessed
    span: tuple[int, int]  # where in the text it was found


def _hour24(hour: int, meridiem: str | None) -> int:
    if meridiem == "p":
        return hour if hour == 12 else hour + 12
    if meridiem == "a":
        return 0 if hour == 12 else hour
    return hour


def _interpret(h1, m1, ap1, h2, m2, ap2) -> tuple[int, int, bool] | None:
    got = _interpret_unchecked(h1, m1, ap1, h2, m2, ap2)
    if got is None or not (0 <= got[0] < got[1] <= 24 * 60):
        return None  # "23:30-24:50" is not a class on one day
    return got


def _interpret_unchecked(h1, m1, ap1, h2, m2, ap2) -> tuple[int, int, bool] | None:
    zero_padded = h1.startswith("0") and len(h1) == 2
    h1, h2 = int(h1), int(h2)
    m1, m2 = int(m1 or 0), int(m2 or 0)
    if not (0 < h1 <= 24 and 0 < h2 <= 24) or m1 > 59 or m2 > 59:
        return None
    ap1 = ap1.lower() if ap1 else None
    ap2 = ap2.lower() if ap2 else None
    inferred = False
    if ap1 is None and ap2 is not None:
        # "2-4 pm": the start shares the end's meridiem unless that puts it
        # after the end ("11-12:30 pm" is 11 am to 12:30 pm).
        start = _hour24(h1, ap2) * 60 + m1
        end = _hour24(h2, ap2) * 60 + m2
        if start >= end:
            start = _hour24(h1, "a") * 60 + m1
        return start, end, False
    if ap1 is not None or ap2 is not None:
        return _hour24(h1, ap1) * 60 + m1, _hour24(h2, ap2 or ap1) * 60 + m2, False
    if h1 > 12 or h2 > 12 or zero_padded:  # already 24-hour: "13:20", "06:00"
        start, end = h1 * 60 + m1, h2 * 60 + m2
        return (start, end, False) if start < end else None
    # No am/pm anywhere. College classes run in daytime, so an hour below 7
    # means afternoon ("2.00 - 2.50"), and an end hour below the start hour
    # crossed noon ("12.10 - 1.00"). Both are guesses, so they are flagged.
    if h1 < 7:
        h1, inferred = h1 + 12, True
    if h2 < 7 or (h2 < h1 and h2 + 12 <= 24):
        h2, inferred = h2 + 12, True
    start, end = h1 * 60 + m1, h2 * 60 + m2
    return (start, end, inferred) if start < end else None


def find_ranges(text: str) -> list[TimeRange]:
    """Every time range in `text`, in order. Bare numbers such as "2026-27"
    or "LH-101" are not ranges: one side needs minutes or am/pm, or the
    words "to" or "till". Without a separator, both sides need minutes."""
    out = []
    for m in RANGE.finditer(text):
        h1, m1, ap1, sep, h2, m2, ap2 = m.groups()
        if sep is None and not (m1 and m2):
            continue  # "13:20 14:10" (OCR lost the dash) is a range; "9 10" is not
        worded = sep is not None and sep.isalpha()
        if not (m1 or m2 or ap1 or ap2 or worded):
            continue
        got = _interpret(h1, m1, ap1, h2, m2, ap2)
        if got:
            out.append(TimeRange(got[0], got[1], got[2], m.span()))
    return out


def single_range(text: str) -> TimeRange | None:
    """The range in `text` when it holds exactly one."""
    found = find_ranges(text)
    return found[0] if len(found) == 1 else None
