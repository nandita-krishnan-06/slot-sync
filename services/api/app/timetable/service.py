"""The owner's semesters: create, start next, end, change zone, delete.

Every function takes the caller's id from the verified token, and a
semester id that belongs to someone else gives the same 404 as one that does
not exist (the groups pattern, decision 066). Only the owner ever writes.

Changes to a person's semesters first lock their profile row, so creating,
starting the next and ending are applied one at a time per person. The
partial unique index on active semesters is the backstop: if two requests
still race, the loser gets the same 409 a serial request would.
"""

import uuid
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.profiles.models import Profile
from app.timetable.models import (
    ClassCancellation,
    ExamPeriod,
    Semester,
    TimetableClass,
)
from app.timetable.rules import (
    availability_changed,
    format_hhmm,
    overlapping_pairs,
    semester_number,
)
from app.timetable.schemas import (
    ClassesUpdate,
    ClassOut,
    MyTimetable,
    SemesterCreate,
    SemesterOut,
    SemesterTimetable,
)

ONE_ACTIVE = "uq_semesters_one_active"
NUMBER_TAKEN = "uq_semesters_user_number"


def error(status_code: int, code: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code})


def semester_not_found() -> HTTPException:
    # One answer for "no such semester" and "not your semester".
    return error(404, "semester_not_found")


def semester_out(semester: Semester) -> SemesterOut:
    return SemesterOut(
        id=semester.id,
        number=semester_number(semester.year, semester.term),
        year=semester.year,
        term=semester.term,
        timezone=semester.timezone,
        status="active" if semester.ended_at is None else "ended",
        started_at=semester.started_at,
        ended_at=semester.ended_at,
        revision=semester.revision,
        version=semester.version,
        confirmed_revision=semester.confirmed_revision,
        confirmed_at=semester.confirmed_at,
        ready=semester.confirmed_revision == semester.revision,
    )


def classes_of(db: Session, semester_id: uuid.UUID) -> list[ClassOut]:
    rows = db.scalars(
        select(TimetableClass)
        .where(TimetableClass.semester_id == semester_id)
        .order_by(
            TimetableClass.weekday, TimetableClass.start_minute, TimetableClass.id
        )
    )
    return [
        ClassOut(
            id=row.id,
            weekday=row.weekday,
            start=format_hhmm(row.start_minute),
            end=format_hhmm(row.end_minute),
            subject=row.subject,
            classroom=row.classroom,
        )
        for row in rows
    ]


def _lock_person(db: Session, me: uuid.UUID) -> None:
    # FOR NO KEY UPDATE: inserting a semester takes KEY SHARE on the profile
    # through the foreign key, which FOR UPDATE would conflict with.
    db.execute(
        select(Profile.user_id)
        .where(Profile.user_id == me)
        .with_for_update(key_share=True)
    )


def _clock(db: Session) -> datetime:
    """The database's current time, read after this transaction's locks.

    Not now(): that is when the transaction began, which can be earlier than
    a semester another request created while this one waited for the lock.
    Ending that semester at now() would end it before it started.
    """
    return db.scalar(select(func.clock_timestamp()))


def _active(db: Session, me: uuid.UUID, *, lock: bool = False) -> Semester | None:
    query = select(Semester).where(Semester.user_id == me, Semester.ended_at.is_(None))
    if lock:
        query = query.with_for_update()
    return db.scalar(query)


def get_owned(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, *, lock: bool = False
) -> Semester:
    query = select(Semester).where(Semester.id == semester_id, Semester.user_id == me)
    if lock:
        query = query.with_for_update()
    semester = db.scalar(query)
    if semester is None:
        raise semester_not_found()
    return semester


def get_active_owned(db: Session, me: uuid.UUID, semester_id: uuid.UUID) -> Semester:
    """The caller's semester, locked, refusing ended ones (read-only)."""
    semester = get_owned(db, me, semester_id, lock=True)
    if semester.ended_at is not None:
        raise error(409, "semester_ended")
    return semester


def check_version(semester: Semester, base: int) -> None:
    """Refuse a write that started from an older version (another tab saved)."""
    if semester.version != base:
        raise error(409, "stale_version")


def timetable_of(db: Session, semester: Semester) -> SemesterTimetable:
    return SemesterTimetable(
        semester=semester_out(semester), classes=classes_of(db, semester.id)
    )


def my_timetable(db: Session, me: uuid.UUID) -> MyTimetable:
    semester = _active(db, me)
    if semester is None:
        return MyTimetable(semester=None, classes=[])
    return MyTimetable(
        semester=semester_out(semester), classes=classes_of(db, semester.id)
    )


def list_semesters(db: Session, me: uuid.UUID) -> list[SemesterOut]:
    rows = db.scalars(
        select(Semester)
        .where(Semester.user_id == me)
        .order_by(Semester.started_at.desc(), Semester.created_at.desc())
    )
    return [semester_out(row) for row in rows]


def read_semester(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID
) -> SemesterTimetable:
    return timetable_of(db, get_owned(db, me, semester_id))


def create_semester(db: Session, me: uuid.UUID, body: SemesterCreate) -> Semester:
    """Create the caller's active semester, optionally ending the current one.

    Ending and creating happen in one transaction, and the old semester's end
    is exactly the new one's start, so coverage has no gap and no overlap.
    """
    _lock_person(db, me)
    taken = db.scalar(
        select(func.count())
        .select_from(Semester)
        .where(
            Semester.user_id == me,
            Semester.year == body.year,
            Semester.term == body.term,
        )
    )
    if taken:
        raise error(409, "semester_number_taken")
    current = _active(db, me, lock=True)
    moment = _clock(db)
    if current is not None:
        if not body.end_current:
            raise error(409, "semester_active")
        current.ended_at = moment
        current.updated_at = moment
        db.flush()
    semester = Semester(
        user_id=me,
        year=body.year,
        term=body.term,
        timezone=body.timezone,
        started_at=moment,
    )
    db.add(semester)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        if constraint == ONE_ACTIVE:
            raise error(409, "semester_active") from exc
        if constraint == NUMBER_TAKEN:
            raise error(409, "semester_number_taken") from exc
        raise
    db.refresh(semester)
    return semester


def change_timezone(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, timezone: str, base: int
) -> Semester:
    semester = get_active_owned(db, me, semester_id)
    check_version(semester, base)
    if semester.timezone != timezone:
        semester.timezone = timezone
        semester.revision += 1
        semester.version += 1
        semester.updated_at = func.now()
        # Exams keep their wall-clock times too, so their real moments move
        # and every exam timetable needs confirming again (Task 029 D5).
        db.execute(
            update(ExamPeriod)
            .where(ExamPeriod.semester_id == semester.id)
            .values(
                revision=ExamPeriod.revision + 1,
                version=ExamPeriod.version + 1,
                updated_at=func.now(),
            )
        )
    db.commit()
    db.refresh(semester)
    return semester


def end_semester(db: Session, me: uuid.UUID, semester_id: uuid.UUID) -> Semester:
    semester = get_active_owned(db, me, semester_id)
    moment = _clock(db)
    semester.ended_at = moment
    semester.updated_at = moment
    db.commit()
    db.refresh(semester)
    return semester


def delete_semester(db: Session, me: uuid.UUID, semester_id: uuid.UUID) -> None:
    semester = get_owned(db, me, semester_id, lock=True)
    db.delete(semester)  # its classes go with it (ON DELETE CASCADE)
    db.commit()


def replace_classes(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, body: ClassesUpdate
) -> Semester:
    """Save the whole week atomically, optionally confirming it.

    The new list replaces the old: classes sent with an id are updated in
    place (ids stay stable), classes without one are added, and the rest are
    deleted, with their cancellations. A class moved to another weekday loses
    its cancellations; a new time on the same weekday keeps them. Overlaps
    are refused before anything is written, listing every
    conflicting pair by position in the request, so the previous timetable
    stays intact (AC-12). Only a change to the week's busy times increases
    `revision` and so invalidates readiness; subject and classroom edits
    increase only `version` (decision D9).
    """
    semester = get_active_owned(db, me, semester_id)
    check_version(semester, body.base_version)

    sent_ids = [c.id for c in body.classes if c.id is not None]
    if len(sent_ids) != len(set(sent_ids)):
        raise error(422, "duplicate_class_id")
    existing = {
        row.id: row
        for row in db.scalars(
            select(TimetableClass).where(TimetableClass.semester_id == semester.id)
        )
    }
    if any(class_id not in existing for class_id in sent_ids):
        raise error(422, "unknown_class")

    new_slots = [c.slot for c in body.classes]
    pairs = overlapping_pairs(new_slots)
    if pairs:
        raise HTTPException(
            status_code=422,
            detail={"code": "classes_overlap", "overlaps": [list(p) for p in pairs]},
        )

    old_slots = [(r.weekday, r.start_minute, r.end_minute) for r in existing.values()]
    old_rows = {
        r.id: (r.weekday, r.start_minute, r.end_minute, r.subject, r.classroom)
        for r in existing.values()
    }

    # Two classes may trade times within one save; check overlap at commit.
    db.execute(text("SET CONSTRAINTS app.ex_timetable_classes_no_overlap DEFERRED"))
    kept = set(sent_ids)
    changed = False
    moved: list[uuid.UUID] = []
    for class_id, row in existing.items():
        if class_id not in kept:
            db.delete(row)
            changed = True
    for item in body.classes:
        weekday, start, end = item.slot
        values = (weekday, start, end, item.subject, item.classroom)
        if item.id is None:
            db.add(
                TimetableClass(
                    semester_id=semester.id,
                    weekday=weekday,
                    start_minute=start,
                    end_minute=end,
                    subject=item.subject,
                    classroom=item.classroom,
                )
            )
            changed = True
        elif old_rows[item.id] != values:
            row = existing[item.id]
            if row.weekday != weekday:
                # Its cancellations name dates on the old weekday, which no
                # longer have this class (Task 029 decision D7).
                moved.append(item.id)
            row.weekday, row.start_minute, row.end_minute = weekday, start, end
            row.subject, row.classroom = item.subject, item.classroom
            changed = True

    if moved:
        db.execute(
            delete(ClassCancellation).where(ClassCancellation.class_id.in_(moved))
        )
    if changed:
        semester.version += 1
        semester.updated_at = func.now()
        if availability_changed(old_slots, new_slots):
            semester.revision += 1
    if body.confirm:
        _confirm(db, semester)
    db.commit()
    db.refresh(semester)
    return semester


def _confirm(db: Session, semester: Semester) -> None:
    # Confirming the already-confirmed revision keeps the original time.
    if semester.confirmed_revision != semester.revision:
        # Read the clock first: the query would autoflush a half-set row.
        moment = _clock(db)
        semester.confirmed_revision = semester.revision
        semester.confirmed_at = moment


def confirm(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, revision: int
) -> Semester:
    """Declare the week complete as the owner saw it, including when empty.

    Refused with 409 if the timetable's busy times changed since the owner
    looked (another tab saved), so nobody confirms a week they did not see.
    """
    semester = get_active_owned(db, me, semester_id)
    if semester.revision != revision:
        raise error(409, "stale_revision")
    _confirm(db, semester)
    db.commit()
    db.refresh(semester)
    return semester
