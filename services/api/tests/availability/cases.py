"""PRD acceptance cases for the availability engine, by AC id (Task 028c).

Each case is plain data: participants' facts, a search request and the
exact expected result. Milestone 13's API tests can replay the same cases
over HTTP (plan decision D11). Cases needing milestone 12 facts (exams,
cancellations, holidays, private blocks: AC-09, AC-10, AC-11, AC-29) are
added there.

Times are written in the fixture zone, Asia/Kolkata, unless a case says
otherwise.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from app.availability.intervals import Interval
from app.availability.localtime import zone
from app.availability.model import PersonFacts
from app.availability.regular import SemesterFacts, regular_facts
from app.availability.search import Outcome, SearchRequest, TimeFilter

KOLKATA = zone("Asia/Kolkata")


def k(day: int, hour: int = 0, minute: int = 0) -> datetime:
    """An instant in January 2027, written in Asia/Kolkata wall time."""
    return datetime(2027, 1, day, hour, minute, tzinfo=KOLKATA)


def iv(start: datetime, end: datetime) -> Interval:
    return Interval(start, end)


def minutes(n: int) -> timedelta:
    return timedelta(minutes=n)


def facts(coverage=(), busy=()) -> PersonFacts:
    return PersonFacts.of(coverage, busy)


def empty_semester(
    start: datetime, end: datetime | None, *, confirmed: bool, tz: str = "Asia/Kolkata"
):
    return SemesterFacts(uuid.uuid4(), tz, start, end, 1, 1 if confirmed else 0)


@dataclass(frozen=True)
class Case:
    id: str
    description: str
    people: dict[str, PersonFacts]
    request: SearchRequest
    windows: tuple[Interval, ...]
    outcome: Outcome
    unknown_present: bool = False
    unknown_participants: frozenset[str] = field(default_factory=frozenset)


def _ac07() -> list[Case]:
    window = iv(k(11, 9), k(11, 10))
    request = SearchRequest(window, minutes(30))
    term = k(1)
    return [
        Case(
            "AC-07 confirmed",
            "A confirmed empty timetable is free throughout 09:00 to 10:00.",
            {"a": regular_facts([empty_semester(term, None, confirmed=True)], window)},
            request,
            (window,),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-07 unconfirmed",
            "The same timetable unconfirmed gives no window.",
            {"a": regular_facts([empty_semester(term, None, confirmed=False)], window)},
            request,
            (),
            Outcome.INSUFFICIENT_INFORMATION,
            unknown_present=True,
            unknown_participants=frozenset({"a"}),
        ),
    ]


def _ac08() -> list[Case]:
    window = iv(k(9, 23), k(12, 1))
    semester = empty_semester(k(10), k(12), confirmed=True)
    return [
        Case(
            "AC-08",
            "Coverage from 00:00 on 10 January to 00:00 on 12 January; nothing outside it is Free.",
            {"a": regular_facts([semester], window)},
            SearchRequest(window, minutes(60)),
            (iv(k(10), k(12)),),
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE,
            unknown_present=True,
            unknown_participants=frozenset({"a"}),
        )
    ]


def _ac12() -> list[Case]:
    window = iv(k(11, 9), k(11, 13))
    classes = facts([window], [iv(k(11, 10), k(11, 11)), iv(k(11, 11), k(11, 12))])
    joined = facts([iv(k(11, 9), k(11, 11)), iv(k(11, 11), k(11, 13))])
    return [
        Case(
            "AC-12 touching classes",
            "Classes meeting at 11:00 create no zero-length window at 11:00.",
            {"a": classes},
            SearchRequest(window, minutes(1)),
            (iv(k(11, 9), k(11, 10)), iv(k(11, 12), k(11, 13))),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-12 adjacent free",
            "Free spans touching at 11:00 join when everyone stays Free.",
            {"a": joined, "b": facts([window])},
            SearchRequest(window, minutes(240)),
            (window,),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-12 broken by Unknown",
            "They do not join across five minutes of someone's Unknown time.",
            {
                "a": joined,
                "b": facts([iv(k(11, 9), k(11, 11)), iv(k(11, 11, 5), k(11, 13))]),
            },
            SearchRequest(window, minutes(240)),
            (),
            Outcome.INSUFFICIENT_INFORMATION,
            unknown_present=True,
            unknown_participants=frozenset({"b"}),
        ),
    ]


def _ac13() -> list[Case]:
    window = iv(
        datetime(2027, 1, 10, 18, tzinfo=UTC), datetime(2027, 1, 10, 23, tzinfo=UTC)
    )
    # A, in Asia/Kolkata, is covered 01:00 to 02:30 on 11 January local
    # (19:30 to 21:00 UTC); B, in UTC, is covered 20:00 to 22:00 UTC.
    a = empty_semester(k(11, 1), k(11, 2, 30), confirmed=True)
    b = empty_semester(
        datetime(2027, 1, 10, 20, tzinfo=UTC),
        datetime(2027, 1, 10, 22, tzinfo=UTC),
        confirmed=True,
        tz="UTC",
    )
    return [
        Case(
            "AC-13",
            "Zones meet at exactly 20:00 to 21:00 UTC, shown as 01:30 to 02:30 in Asia/Kolkata.",
            {"a": regular_facts([a], window), "b": regular_facts([b], window)},
            SearchRequest(window, minutes(60)),
            (iv(k(11, 1, 30), k(11, 2, 30)),),
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE,
            unknown_present=True,
            unknown_participants=frozenset({"a", "b"}),
        )
    ]


def _ac17() -> list[Case]:
    window = iv(k(11, 10), k(11, 13))
    return [
        Case(
            "AC-17",
            "Two windows around an hour where one person is Unknown.",
            {
                "a": facts([window]),
                "b": facts([iv(k(11, 10), k(11, 11)), iv(k(11, 12), k(11, 13))]),
                "c": facts([window]),
            },
            SearchRequest(window, minutes(30)),
            (iv(k(11, 10), k(11, 11)), iv(k(11, 12), k(11, 13))),
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE,
            unknown_present=True,
            unknown_participants=frozenset({"b"}),
        )
    ]


def _ac18() -> list[Case]:
    window = iv(k(11, 0), k(12, 0))
    everyone = {
        "a": facts([iv(k(11, 8), k(11, 20))]),
        "b": facts([iv(k(11, 8), k(11, 20))]),
    }
    morning = TimeFilter("Asia/Kolkata", ((9 * 60, 10 * 60),))
    return [
        Case(
            "AC-18 exact minimum",
            "A filter clipping a window to exactly the minimum still qualifies.",
            everyone,
            SearchRequest(window, minutes(60), morning),
            (iv(k(11, 9), k(11, 10)),),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-18 just short",
            "One minute more than the filter allows gives nothing.",
            everyone,
            SearchRequest(window, minutes(61), morning),
            (),
            Outcome.NO_MATCH,
        ),
        Case(
            "AC-18 no filter",
            "Without the filter the underlying window is unchanged.",
            everyone,
            SearchRequest(window, minutes(60)),
            (iv(k(11, 8), k(11, 20)),),
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE,
            unknown_present=True,
            unknown_participants=frozenset({"a", "b"}),
        ),
    ]


def _ac19() -> list[Case]:
    window = iv(k(11, 10), k(11, 11))
    request = SearchRequest(window, minutes(45))
    unknown_b = facts()
    return [
        Case(
            "AC-19 impossible",
            "B Unknown throughout, A Busy 10:20 to 10:40: no 45 minutes is possible.",
            {"a": facts([window], [iv(k(11, 10, 20), k(11, 10, 40))]), "b": unknown_b},
            request,
            (),
            Outcome.NO_MATCH,
            unknown_present=True,
        ),
        Case(
            "AC-19 insufficient",
            "B Unknown throughout, A Free: a window is possible but not confirmed.",
            {"a": facts([window]), "b": unknown_b},
            request,
            (),
            Outcome.INSUFFICIENT_INFORMATION,
            unknown_present=True,
            unknown_participants=frozenset({"b"}),
        ),
        Case(
            "AC-19 no match",
            "Both fully known with no 45-minute overlap.",
            {
                "a": facts([window], [iv(k(11, 10, 30), k(11, 11))]),
                "b": facts([window], [iv(k(11, 10), k(11, 10, 30))]),
            },
            request,
            (),
            Outcome.NO_MATCH,
        ),
    ]


def _ac31() -> list[Case]:
    window = iv(k(11, 10), k(11, 13))
    people = {
        "a": facts([window], [iv(k(11, 12), k(11, 13))]),
        "b": facts([window], [iv(k(11, 10), k(11, 11))]),
    }
    return [
        Case(
            "AC-31 60 minutes",
            "A Free 10:00 to 12:00 and B Free 11:00 to 13:00 meet for exactly an hour.",
            people,
            SearchRequest(window, minutes(60)),
            (iv(k(11, 11), k(11, 12)),),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-31 61 minutes",
            "One minute more finds nothing, and nothing is possible.",
            people,
            SearchRequest(window, minutes(61)),
            (),
            Outcome.NO_MATCH,
        ),
    ]


def _ac36() -> list[Case]:
    window = iv(k(11, 23, 45), k(12, 0, 30))
    term = k(1)
    covered = regular_facts([empty_semester(term, None, confirmed=True)], window)
    until_midnight = regular_facts(
        [empty_semester(term, k(12), confirmed=True)], window
    )
    return [
        Case(
            "AC-36 across midnight",
            "23:45 to 00:30 is one 45-minute window, not split at midnight.",
            {"a": covered, "b": covered},
            SearchRequest(window, minutes(45)),
            (window,),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-36 overnight filter",
            "A 22:00 to 02:00 filter keeps it whole.",
            {"a": covered, "b": covered},
            SearchRequest(
                window, minutes(45), TimeFilter("Asia/Kolkata", ((22 * 60, 2 * 60),))
            ),
            (window,),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-36 coverage ends at midnight",
            "If one person's coverage ends at midnight, no window is confirmed.",
            {"a": covered, "b": until_midnight},
            SearchRequest(window, minutes(45)),
            (),
            Outcome.INSUFFICIENT_INFORMATION,
            unknown_present=True,
            unknown_participants=frozenset({"b"}),
        ),
    ]


CASES: list[Case] = [
    *_ac07(),
    *_ac08(),
    *_ac12(),
    *_ac13(),
    *_ac17(),
    *_ac18(),
    *_ac19(),
    *_ac31(),
    *_ac36(),
]
