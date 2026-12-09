"""Another person's active timetable, as the privacy rule allows (Task 026e).

Every read goes through app.privacy.service.decide, the single place SlotSync
decides what a viewer may see of an owner (decision 064):
- blocked in either direction: the same 404 as an unknown username;
- no friendship or shared group: 403 no_relationship, nothing else;
- availability only: weekdays and times, never subject, classroom or the
  semester number;
- full: the timetable as its owner sees it, minus internal ids.

Only the active semester is shared. Ended semesters stay with their owner.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.privacy.policy import Visibility
from app.privacy.service import decide
from app.relationships.service import error, find_person, person_not_found
from app.timetable.models import Semester, TimetableClass
from app.timetable.rules import format_hhmm, semester_number
from app.timetable.schemas import (
    PersonTimetableAvailability,
    PersonTimetableFull,
    SharedClassAvailability,
    SharedClassFull,
    SharedSemesterAvailability,
    SharedSemesterFull,
)


def person_timetable(
    db: Session, me: uuid.UUID, username: str
) -> PersonTimetableFull | PersonTimetableAvailability:
    owner = find_person(db, me, username)
    decision = decide(db, owner.user_id, me)
    if decision.reason == "blocked":
        raise person_not_found()
    if not decision.allowed:
        raise error(403, "no_relationship")

    semester = db.scalar(
        select(Semester).where(
            Semester.user_id == owner.user_id, Semester.ended_at.is_(None)
        )
    )
    rows = (
        list(
            db.scalars(
                select(TimetableClass)
                .where(TimetableClass.semester_id == semester.id)
                .order_by(
                    TimetableClass.weekday,
                    TimetableClass.start_minute,
                    TimetableClass.id,
                )
            )
        )
        if semester
        else []
    )
    ready = semester is not None and semester.confirmed_revision == semester.revision

    if decision.level == Visibility.FULL:
        return PersonTimetableFull(
            semester=SharedSemesterFull(
                number=semester_number(semester.year, semester.term),
                timezone=semester.timezone,
                ready=ready,
            )
            if semester
            else None,
            classes=[
                SharedClassFull(
                    weekday=r.weekday,
                    start=format_hhmm(r.start_minute),
                    end=format_hhmm(r.end_minute),
                    subject=r.subject,
                    classroom=r.classroom,
                )
                for r in rows
            ],
        )
    return PersonTimetableAvailability(
        semester=SharedSemesterAvailability(timezone=semester.timezone, ready=ready)
        if semester
        else None,
        classes=[
            SharedClassAvailability(
                weekday=r.weekday,
                start=format_hhmm(r.start_minute),
                end=format_hhmm(r.end_minute),
            )
            for r in rows
        ],
    )
