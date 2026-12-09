"""One person's Free, Busy and Unknown time inside a window (Task 028b).

The rule from the PRD, as set operations on the window W:

    Busy    = busy evidence within W
    Free    = (confirmed coverage within W) minus Busy
    Unknown = W minus Free minus Busy

Busy comes first, so a known class stays Busy even where the timetable is
not confirmed (decision 045). Free needs confirmation (031). Whatever is
left, including time outside every semester, is Unknown.
"""

from app.availability.intervals import Interval, clip, subtract
from app.availability.model import PersonFacts, Segment, Status


def person_timeline(facts: PersonFacts, window: Interval) -> list[Segment]:
    """Sorted segments that tile window exactly, one status each.

    Neighbouring segments always differ in status, because each status's
    intervals are normalised and the three sets are disjoint.
    """
    busy = clip(facts.busy, window)
    free = subtract(clip(facts.coverage, window), busy)
    unknown = subtract([window], busy + free)
    segments = (
        [Segment(i, Status.BUSY) for i in busy]
        + [Segment(i, Status.FREE) for i in free]
        + [Segment(i, Status.UNKNOWN) for i in unknown]
    )
    return sorted(segments, key=lambda segment: segment.interval.start)
