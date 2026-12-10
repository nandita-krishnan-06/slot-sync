"""PRD acceptance cases for the availability engine, by AC id (Task 028c).

Each case is plain data: participants' facts, a search request and the
exact expected result. Milestone 13's API tests can replay the same cases
over HTTP (plan decision D11). Milestone 12 (Task 029a) added the cases
that need exams, cancellations, holidays and private blocks: AC-09, AC-10,
AC-11 and AC-29.

Times are written in the fixture zone, Asia/Kolkata, unless a case says
otherwise.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta

from app.availability.exceptions import (
    BusyBlockFacts,
    Cancellation,
    ExamFacts,
    ExamPeriodFacts,
    Holiday,
)
from app.availability.intervals import Interval
from app.availability.localtime import zone
from app.availability.model import PersonFacts
from app.availability.regular import SemesterFacts, WeeklyClass
from app.availability.resolver import person_facts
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
            {
                "a": person_facts(
                    [empty_semester(term, None, confirmed=True)], (), window
                )
            },
            request,
            (window,),
            Outcome.WINDOWS,
        ),
        Case(
            "AC-07 unconfirmed",
            "The same timetable unconfirmed gives no window.",
            {
                "a": person_facts(
                    [empty_semester(term, None, confirmed=False)], (), window
                )
            },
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
            {"a": person_facts([semester], (), window)},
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
            {"a": person_facts([a], (), window), "b": person_facts([b], (), window)},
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
    covered = person_facts([empty_semester(term, None, confirmed=True)], (), window)
    until_midnight = person_facts(
        [empty_semester(term, k(12), confirmed=True)], (), window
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


# --- Milestone 12 facts ------------------------------------------------------

MONDAY = date(2027, 1, 11)


def hm(text: str) -> int:
    """Minutes since local midnight for "HH:MM"."""
    hours, mins = text.split(":")
    return int(hours) * 60 + int(mins)


def weekly(weekday: int, start: str, end: str, class_id=None) -> WeeklyClass:
    return WeeklyClass(class_id or uuid.uuid4(), weekday, hm(start), hm(end))


def exam(day: date, start: str, end: str) -> ExamFacts:
    return ExamFacts(uuid.uuid4(), day, hm(start), hm(end))


def exam_period(
    start: tuple[date, str],
    end: tuple[date, str],
    *exams: ExamFacts,
    confirmed: bool,
) -> ExamPeriodFacts:
    return ExamPeriodFacts(
        uuid.uuid4(),
        start[0],
        hm(start[1]),
        end[0],
        hm(end[1]),
        revision=2,
        confirmed_revision=2 if confirmed else 1,
        exams=exams,
    )


def block(start: datetime, end: datetime) -> BusyBlockFacts:
    return BusyBlockFacts(start, end)


def term(
    *classes: WeeklyClass,
    confirmed: bool = True,
    ended_at: datetime | None = None,
    **exceptions,
) -> SemesterFacts:
    """A semester from 1 January 2027 in Asia/Kolkata."""
    return SemesterFacts(
        uuid.uuid4(),
        "Asia/Kolkata",
        k(1),
        ended_at,
        3,
        3 if confirmed else 2,
        classes,
        **exceptions,
    )


def _ac09() -> list[Case]:
    window = iv(k(11, 10), k(11, 13))
    request = SearchRequest(window, minutes(30))
    lecture = weekly(1, "11:00", "12:00")
    private = [block(k(11, 12), k(11, 12, 30))]

    def person(period: ExamPeriodFacts) -> PersonFacts:
        semester = term(lecture, ended_at=k(11, 13), exam_periods=(period,))
        return person_facts([semester], private, window)

    exams_open = (MONDAY, "11:00")
    exams_close = (date(2027, 1, 15), "24:00")
    return [
        Case(
            "AC-09 unconfirmed exams",
            "Exams replace the 11:00 class; only 10:00 to 11:00 is confirmed and "
            "the block stays Busy.",
            {"a": person(exam_period(exams_open, exams_close, confirmed=False))},
            request,
            (iv(k(11, 10), k(11, 11)),),
            Outcome.WINDOWS_WITH_INCOMPLETE_COVERAGE,
            unknown_present=True,
            unknown_participants=frozenset({"a"}),
        ),
        Case(
            "AC-09 confirmed exams",
            "Confirmed exam coverage 11:00 to 13:00 with one exam 11:30 to 12:00.",
            {
                "a": person(
                    exam_period(
                        exams_open,
                        exams_close,
                        exam(MONDAY, "11:30", "12:00"),
                        confirmed=True,
                    )
                )
            },
            request,
            (iv(k(11, 10), k(11, 11, 30)), iv(k(11, 12, 30), k(11, 13))),
            Outcome.WINDOWS,
        ),
    ]


def _ac10() -> list[Case]:
    lecture_id = uuid.uuid4()
    semester = term(
        weekly(1, "10:00", "11:00", lecture_id),
        cancellations=(Cancellation(lecture_id, MONDAY),),
        holidays=(Holiday(date(2027, 1, 18), date(2027, 1, 18)),),
    )
    private = [block(k(18, 10, 30), k(18, 10, 45))]

    def case(name, description, day, windows, outcome) -> Case:
        window = iv(k(day, 10), k(day, 11))
        return Case(
            name,
            description,
            {"a": person_facts([semester], private, window)},
            SearchRequest(window, minutes(15)),
            windows,
            outcome,
        )

    return [
        case(
            "AC-10 cancelled date",
            "The class cancelled on 11 January leaves 10:00 to 11:00 free.",
            11,
            (iv(k(11, 10), k(11, 11)),),
            Outcome.WINDOWS,
        ),
        case(
            "AC-10 holiday",
            "The holiday on 18 January removes the class; the private block still "
            "restricts.",
            18,
            (iv(k(18, 10), k(18, 10, 30)), iv(k(18, 10, 45), k(18, 11))),
            Outcome.WINDOWS,
        ),
        case(
            "AC-10 unaffected recurrence",
            "On 25 January the recurring class still applies.",
            25,
            (),
            Outcome.NO_MATCH,
        ),
    ]


def _ac11() -> list[Case]:
    window = iv(k(11, 11), k(11, 15))
    blocks = [block(k(11, 12), k(11, 13)), block(k(11, 12, 30), k(11, 14))]
    return [
        Case(
            "AC-11",
            "Overlapping private blocks make their combined span 12:00 to 14:00 Busy.",
            {"a": person_facts([term()], blocks, window)},
            SearchRequest(window, minutes(30)),
            (iv(k(11, 11), k(11, 12)), iv(k(11, 14), k(11, 15))),
            Outcome.WINDOWS,
        )
    ]


def _ac29() -> list[Case]:
    window = iv(k(11, 10), k(11, 11))
    request = SearchRequest(window, minutes(15))
    private = [block(k(11, 10, 15), k(11, 10, 30))]
    whole_day = ((MONDAY, "00:00"), (MONDAY, "24:00"))

    def regular(confirmed: bool, *classes: WeeklyClass) -> PersonFacts:
        return person_facts([term(*classes, confirmed=confirmed)], private, window)

    def exams(confirmed: bool, *items: ExamFacts) -> PersonFacts:
        period = exam_period(*whole_day, *items, confirmed=confirmed)
        # The regular week is confirmed and has a 10:00 class: exams replace it.
        semester = term(weekly(1, "10:00", "11:00"), exam_periods=(period,))
        return person_facts([semester], private, window)

    unfinished = {
        "windows": (),
        "outcome": Outcome.INSUFFICIENT_INFORMATION,
        "unknown_present": True,
        "unknown_participants": frozenset({"a"}),
    }
    moved = {
        "windows": (iv(k(11, 10), k(11, 10, 15)), iv(k(11, 10, 30), k(11, 11))),
        "outcome": Outcome.WINDOWS,
    }
    return [
        Case(
            "AC-29 regular, class deleted",
            "Deleting the 10:00 class invalidates readiness: no Free, block Busy.",
            {"a": regular(False)},
            request,
            **unfinished,
        ),
        Case(
            "AC-29 regular, moved and confirmed",
            "The class moved to 11:00 to 12:00 and confirmed.",
            {"a": regular(True, weekly(1, "11:00", "12:00"))},
            request,
            **moved,
        ),
        Case(
            "AC-29 exams, exam deleted",
            "Deleting the 10:00 exam invalidates exam readiness: no Free, block Busy.",
            {"a": exams(False)},
            request,
            **unfinished,
        ),
        Case(
            "AC-29 exams, moved and confirmed",
            "The exam moved to 11:00 to 12:00 and the exam timetable confirmed.",
            {"a": exams(True, exam(MONDAY, "11:00", "12:00"))},
            request,
            **moved,
        ),
    ]


CASES: list[Case] = [
    *_ac07(),
    *_ac08(),
    *_ac09(),
    *_ac10(),
    *_ac11(),
    *_ac12(),
    *_ac13(),
    *_ac17(),
    *_ac18(),
    *_ac19(),
    *_ac29(),
    *_ac31(),
    *_ac36(),
]
