"""One person's Free, Busy and Unknown time (Task 028b)."""

from datetime import UTC, datetime, timedelta
from itertools import pairwise

from hypothesis import given
from hypothesis import strategies as st

from app.availability.intervals import Interval
from app.availability.model import PersonFacts, Segment, Status
from app.availability.timeline import person_timeline

BASE = datetime(2027, 1, 11, tzinfo=UTC)


def at(hhmm: str) -> datetime:
    hours, minutes = hhmm.split(":")
    return BASE + timedelta(hours=int(hours), minutes=int(minutes))


def iv(start: str, end: str) -> Interval:
    return Interval(at(start), at(end))


def test_busy_beats_coverage_and_the_rest_is_unknown():
    facts = PersonFacts.of(
        coverage=[iv("10:00", "16:00")],
        busy=[iv("08:00", "09:30"), iv("12:00", "13:00"), iv("15:30", "18:00")],
    )
    assert person_timeline(facts, iv("09:00", "17:00")) == [
        Segment(
            iv("09:00", "09:30"), Status.BUSY
        ),  # busy outside coverage still counts
        Segment(iv("09:30", "10:00"), Status.UNKNOWN),
        Segment(iv("10:00", "12:00"), Status.FREE),
        Segment(iv("12:00", "13:00"), Status.BUSY),
        Segment(iv("13:00", "15:30"), Status.FREE),
        Segment(iv("15:30", "17:00"), Status.BUSY),
    ]


def test_no_facts_is_unknown_throughout():
    window = iv("09:00", "17:00")
    assert person_timeline(PersonFacts.of([], []), window) == [
        Segment(window, Status.UNKNOWN)
    ]


def test_touching_classes_leave_no_free_gap():
    """Classes meeting at 11:00 give one Busy stretch, no zero-length Free (AC-12)."""
    facts = PersonFacts.of(
        [iv("09:00", "13:00")], [iv("10:00", "11:00"), iv("11:00", "12:00")]
    )
    assert person_timeline(facts, iv("09:00", "13:00")) == [
        Segment(iv("09:00", "10:00"), Status.FREE),
        Segment(iv("10:00", "12:00"), Status.BUSY),
        Segment(iv("12:00", "13:00"), Status.FREE),
    ]


DAY = 24 * 60


@st.composite
def intervals(draw) -> Interval:
    start = draw(st.integers(0, DAY - 1))
    end = min(start + draw(st.integers(1, 8 * 60)), DAY)
    return Interval(BASE + timedelta(minutes=start), BASE + timedelta(minutes=end))


@given(
    st.lists(intervals(), max_size=5), st.lists(intervals(), max_size=8), intervals()
)
def test_timeline_matches_the_rule_minute_by_minute(coverage, busy, window):
    segments = person_timeline(PersonFacts.of(coverage, busy), window)
    # The segments tile the window exactly, and neighbours differ.
    assert segments[0].interval.start == window.start
    assert segments[-1].interval.end == window.end
    for left, right in pairwise(segments):
        assert left.interval.end == right.interval.start
        assert left.status != right.status
    # Each minute has the status the PRD rule gives it.
    for segment in segments:
        minute = segment.interval.start
        while minute < segment.interval.end:
            if any(i.contains(minute) for i in busy):
                expected = Status.BUSY
            elif any(i.contains(minute) for i in coverage):
                expected = Status.FREE
            else:
                expected = Status.UNKNOWN
            assert segment.status == expected
            minute += timedelta(minutes=1)
