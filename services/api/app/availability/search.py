"""Common availability windows and their explanation (Task 028c).

Given each selected person's facts, find the maximal windows where
everyone is known Free, inside the search window and any time-of-day
filter, lasting at least the minimum duration (PRD FIND-03, decisions 003,
035, 043). When there are none, or there could be more, say why (FIND-04,
decision 045).

How it works, in four steps:

1. Each person's timeline tiles the window with Free, Busy and Unknown
   segments (`timeline.py`).
2. A sweep line walks every person's status changes in time order, keeping
   counts of who is Busy, Free and Unknown. Between two changes nobody's
   status moves, so each gap gets one common status: Busy if anyone is
   Busy, Free if everyone is Free, otherwise Unknown. Sorting the changes
   dominates the cost: O(n log n) for n changes.
3. Windows are the Free stretches cut to the allowed time (window and
   filter) that are at least the minimum long. Touching Free stretches join,
   and nothing splits at midnight.
4. For the explanation, a "potential run" is a stretch where nobody is Busy
   (Free or Unknown), cut to the allowed time. Only a potential run at least
   the minimum long could hold a window, so only Unknown inside such a run
   is worth mentioning (plan decision D8).
"""

from collections.abc import Hashable, Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

from app.availability.intervals import Interval, intersect, normalise
from app.availability.localtime import DailyRange, daily_spans, validate_range, zone
from app.availability.model import PersonFacts, Status
from app.availability.timeline import person_timeline

# Safety ceilings against runaway input, far above any limit the API will
# set in milestone 13 (plan decision D10).
MAX_PARTICIPANTS = 200
MAX_SEARCH = timedelta(days=92)


@dataclass(frozen=True, slots=True)
class TimeFilter:
    """Daily local ranges that a window must lie inside (plan decision D6).

    The ranges use `zone`, which the caller chooses (milestone 13 will use
    the requester's display zone). A range whose end is at or before its
    start crosses midnight. Filters only constrain: they never make anyone
    Busy.
    """

    zone: str
    ranges: tuple[DailyRange, ...]

    def __post_init__(self) -> None:
        zone(self.zone)
        if not self.ranges:
            raise ValueError(
                "a time filter needs at least one range; use None for the whole day"
            )
        for start_minute, end_minute in self.ranges:
            validate_range(start_minute, end_minute)


@dataclass(frozen=True, slots=True)
class SearchRequest:
    window: Interval
    minimum: timedelta
    time_filter: TimeFilter | None = None

    def __post_init__(self) -> None:
        if self.minimum <= timedelta(0):
            raise ValueError("the minimum duration must be positive")
        if self.window.duration > MAX_SEARCH:
            raise ValueError("a search may cover at most 92 days")


class Outcome(StrEnum):
    """What the result means (PRD FIND-04, AC-17, AC-19).

    WINDOWS: confirmed windows, and no Unknown time could add or extend one.
    WINDOWS_WITH_INCOMPLETE_COVERAGE: confirmed windows, and Unknown time in
        a long enough stretch could hold more.
    INSUFFICIENT_INFORMATION: no confirmed window, but Unknown time in a long
        enough stretch could hold one.
    NO_MATCH: no window, even treating Unknown as possibly free. When
        `unknown_present` is true the UI can say "no qualifying window is
        possible" rather than plain "no match".
    """

    WINDOWS = "windows"
    WINDOWS_WITH_INCOMPLETE_COVERAGE = "windows_with_incomplete_coverage"
    INSUFFICIENT_INFORMATION = "insufficient_information"
    NO_MATCH = "no_match"


@dataclass(frozen=True, slots=True)
class CommonPiece:
    """A stretch with one common status; `unknown` names who is Unknown."""

    interval: Interval
    status: Status
    unknown: frozenset[Hashable]


@dataclass(frozen=True, slots=True)
class SearchResult:
    outcome: Outcome
    windows: tuple[Interval, ...]
    unknown_present: bool
    # People whose Unknown time lies in a stretch that could hold a window.
    # Milestone 13 decides how much of this to show.
    unknown_participants: frozenset[Hashable]
    # Where that Unknown time lies (within the allowed time), unnamed, so a
    # calendar can shade it (Task 030 plan D8).
    unknown_spans: tuple[Interval, ...] = ()


def common_timeline(
    people: Mapping[Hashable, PersonFacts], window: Interval
) -> list[CommonPiece]:
    """The sweep line: sorted pieces that tile window, one common status each."""
    if not people:
        raise ValueError("select at least one person")
    changes: list[tuple[datetime, Hashable, Status]] = [
        (segment.interval.start, person, segment.status)
        for person, facts in people.items()
        for segment in person_timeline(facts, window)
    ]
    changes.sort(key=lambda change: change[0])

    current: dict[Hashable, Status] = {}
    counts = dict.fromkeys(Status, 0)
    unknown: set[Hashable] = set()
    pieces: list[CommonPiece] = []
    i = 0
    while i < len(changes):
        moment = changes[i][0]
        while i < len(changes) and changes[i][0] == moment:
            _, person, status = changes[i]
            previous = current.get(person)
            if previous is not None:
                counts[previous] -= 1
                unknown.discard(person)
            current[person] = status
            counts[status] += 1
            if status is Status.UNKNOWN:
                unknown.add(person)
            i += 1
        until = changes[i][0] if i < len(changes) else window.end
        if counts[Status.BUSY]:
            pieces.append(
                CommonPiece(Interval(moment, until), Status.BUSY, frozenset())
            )
        elif counts[Status.FREE] == len(people):
            pieces.append(
                CommonPiece(Interval(moment, until), Status.FREE, frozenset())
            )
        else:
            pieces.append(
                CommonPiece(Interval(moment, until), Status.UNKNOWN, frozenset(unknown))
            )
    return pieces


def _intervals(pieces: Iterable[CommonPiece], *statuses: Status) -> list[Interval]:
    return [piece.interval for piece in pieces if piece.status in statuses]


def find_windows(
    people: Mapping[Hashable, PersonFacts], request: SearchRequest
) -> SearchResult:
    """Exact maximal all-Free windows and the outcome that explains them.

    `people` maps each selected participant, by any id, to their facts for
    at least the search window. Identities are already resolved and
    deduplicated by the caller, so nobody can appear twice.
    """
    if len(people) > MAX_PARTICIPANTS:
        raise ValueError(f"a search may include at most {MAX_PARTICIPANTS} people")
    window = request.window
    if request.time_filter is None:
        allowed = [window]
    else:
        allowed = daily_spans(
            request.time_filter.ranges, zone(request.time_filter.zone), window
        )

    pieces = common_timeline(people, window)
    windows = [
        w
        for w in intersect(_intervals(pieces, Status.FREE), allowed)
        if w.duration >= request.minimum
    ]
    runs = [
        r
        for r in intersect(_intervals(pieces, Status.FREE, Status.UNKNOWN), allowed)
        if r.duration >= request.minimum
    ]
    unknown_pieces = [p for p in pieces if p.status is Status.UNKNOWN]
    unknown_present = bool(
        intersect(_intervals(unknown_pieces, Status.UNKNOWN), allowed)
    )

    # Who is Unknown inside a run long enough to matter. Both lists are
    # sorted and disjoint, so one merge walk finds every overlap.
    participants: set[Hashable] = set()
    spans: list[Interval] = []
    j = 0
    for run in runs:
        while j < len(unknown_pieces) and unknown_pieces[j].interval.end <= run.start:
            j += 1
        k = j
        while k < len(unknown_pieces) and unknown_pieces[k].interval.start < run.end:
            piece = unknown_pieces[k].interval
            spans.append(Interval(max(piece.start, run.start), min(piece.end, run.end)))
            participants |= unknown_pieces[k].unknown
            k += 1
    uncertain = bool(spans)

    if windows:
        outcome = (
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE if uncertain else Outcome.WINDOWS
        )
    elif uncertain:
        outcome = Outcome.INSUFFICIENT_INFORMATION
    else:
        outcome = Outcome.NO_MATCH
    return SearchResult(
        outcome,
        tuple(windows),
        unknown_present,
        frozenset(participants),
        tuple(normalise(spans)),
    )
