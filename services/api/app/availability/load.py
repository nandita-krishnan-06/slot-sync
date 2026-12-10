"""Load schedule facts from PostgreSQL for the resolver (Task 029e).

This is the one module of the engine that touches the database. It copies
plain values out of the rows (semesters, classes, cancellations, holidays,
exam periods, exams, busy blocks) into the frozen fact types that
`resolver.person_facts` takes, so the rules stay pure and testable.

It runs seven queries whatever the number of people, each filtered to the
people and the window, so a group search costs the same number of round
trips as a search for one person (Task 029 decision D14). It selects only
the columns availability needs: never a subject, a classroom, a room or a
block's label, so those cannot reach the engine (D10).

Callers authorise first: this module loads whatever ids it is given.
"""

import uuid
from collections import defaultdict
from collections.abc import Collection
from datetime import timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.availability.exceptions import (
    BusyBlockFacts,
    Cancellation,
    ExamFacts,
    ExamPeriodFacts,
    Holiday,
)
from app.availability.intervals import Interval
from app.availability.model import PersonFacts
from app.availability.regular import SemesterFacts, WeeklyClass
from app.availability.resolver import person_facts
from app.busy_blocks.models import BusyBlock
from app.timetable.models import (
    AcademicHoliday,
    ClassCancellation,
    Exam,
    ExamPeriod,
    Semester,
    TimetableClass,
)

# Local dates in any zone lie within a day of the UTC date; two days of
# margin keeps every date-keyed fact a window could need.
_DATE_MARGIN = timedelta(days=2)


def load_facts(
    db: Session, user_ids: Collection[uuid.UUID], window: Interval
) -> dict[uuid.UUID, tuple[list[SemesterFacts], list[BusyBlockFacts]]]:
    """Each person's semesters (with their exceptions) and busy blocks."""
    ids = list(set(user_ids))
    first_day = window.start.date() - _DATE_MARGIN
    last_day = window.end.date() + _DATE_MARGIN

    semesters = list(
        db.execute(
            select(
                Semester.id,
                Semester.user_id,
                Semester.timezone,
                Semester.started_at,
                Semester.ended_at,
                Semester.revision,
                Semester.confirmed_revision,
            ).where(
                Semester.user_id.in_(ids),
                Semester.started_at < window.end,
                or_(Semester.ended_at.is_(None), Semester.ended_at > window.start),
            )
        )
    )
    semester_ids = [row.id for row in semesters]

    classes: dict[uuid.UUID, list[WeeklyClass]] = defaultdict(list)
    for row in db.execute(
        select(
            TimetableClass.id,
            TimetableClass.semester_id,
            TimetableClass.weekday,
            TimetableClass.start_minute,
            TimetableClass.end_minute,
        ).where(TimetableClass.semester_id.in_(semester_ids))
    ):
        classes[row.semester_id].append(
            WeeklyClass(row.id, row.weekday, row.start_minute, row.end_minute)
        )

    cancellations: dict[uuid.UUID, list[Cancellation]] = defaultdict(list)
    for row in db.execute(
        select(
            TimetableClass.semester_id,
            ClassCancellation.class_id,
            ClassCancellation.local_date,
        )
        .join(TimetableClass, TimetableClass.id == ClassCancellation.class_id)
        .where(
            TimetableClass.semester_id.in_(semester_ids),
            ClassCancellation.local_date.between(first_day, last_day),
        )
    ):
        cancellations[row.semester_id].append(
            Cancellation(row.class_id, row.local_date)
        )

    holidays: dict[uuid.UUID, list[Holiday]] = defaultdict(list)
    for row in db.execute(
        select(
            AcademicHoliday.semester_id,
            AcademicHoliday.first_day,
            AcademicHoliday.last_day,
        ).where(
            AcademicHoliday.semester_id.in_(semester_ids),
            AcademicHoliday.last_day >= first_day,
            AcademicHoliday.first_day <= last_day,
        )
    ):
        holidays[row.semester_id].append(Holiday(row.first_day, row.last_day))

    periods = list(
        db.execute(
            select(
                ExamPeriod.id,
                ExamPeriod.semester_id,
                ExamPeriod.start_date,
                ExamPeriod.start_minute,
                ExamPeriod.end_date,
                ExamPeriod.end_minute,
                ExamPeriod.revision,
                ExamPeriod.confirmed_revision,
            ).where(
                ExamPeriod.semester_id.in_(semester_ids),
                ExamPeriod.end_date >= first_day,
                ExamPeriod.start_date <= last_day,
            )
        )
    )
    exams: dict[uuid.UUID, list[ExamFacts]] = defaultdict(list)
    for row in db.execute(
        select(
            Exam.id, Exam.period_id, Exam.local_date, Exam.start_minute, Exam.end_minute
        ).where(Exam.period_id.in_([p.id for p in periods]))
    ):
        exams[row.period_id].append(
            ExamFacts(row.id, row.local_date, row.start_minute, row.end_minute)
        )
    exam_periods: dict[uuid.UUID, list[ExamPeriodFacts]] = defaultdict(list)
    for p in periods:
        exam_periods[p.semester_id].append(
            ExamPeriodFacts(
                p.id,
                p.start_date,
                p.start_minute,
                p.end_date,
                p.end_minute,
                p.revision,
                p.confirmed_revision,
                tuple(exams[p.id]),
            )
        )

    result: dict[uuid.UUID, tuple[list[SemesterFacts], list[BusyBlockFacts]]] = {
        user_id: ([], []) for user_id in ids
    }
    for s in semesters:
        result[s.user_id][0].append(
            SemesterFacts(
                s.id,
                s.timezone,
                s.started_at,
                s.ended_at,
                s.revision,
                s.confirmed_revision,
                tuple(classes[s.id]),
                tuple(cancellations[s.id]),
                tuple(holidays[s.id]),
                tuple(exam_periods[s.id]),
            )
        )
    for row in db.execute(
        select(BusyBlock.user_id, BusyBlock.starts_at, BusyBlock.ends_at).where(
            BusyBlock.user_id.in_(ids),
            BusyBlock.starts_at < window.end,
            BusyBlock.ends_at > window.start,
        )
    ):
        result[row.user_id][1].append(BusyBlockFacts(row.starts_at, row.ends_at))
    return result


def load_person_facts(
    db: Session, user_ids: Collection[uuid.UUID], window: Interval
) -> dict[uuid.UUID, PersonFacts]:
    """Resolved coverage and busy time for each person inside window."""
    return {
        user_id: person_facts(semesters, blocks, window)
        for user_id, (semesters, blocks) in load_facts(db, user_ids, window).items()
    }
