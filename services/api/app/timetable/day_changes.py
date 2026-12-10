"""Class cancellations and personal academic holidays (Task 029b; TT-04).

Both are date-specific changes to a semester's regular week, owned by the
semester's owner and read by the availability resolver (milestone 12). They
never change readiness (decision 046): a cancellation or holiday on a
confirmed week becomes free time, on an unconfirmed week Unknown time.

Writes need the owner's active semester, locked, like every other change to
a semester, so the per-semester limits hold under concurrent requests. Ended
semesters are read-only (071). Dates are local dates in the semester's zone.
"""

import uuid
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.timetable.models import AcademicHoliday, ClassCancellation, TimetableClass
from app.timetable.schemas import CancellationOut, HolidayIn, HolidayOut
from app.timetable.service import error, get_active_owned, get_owned

MAX_CANCELLATIONS = 200  # per semester (Task 029 decision D7)
MAX_HOLIDAYS = 50  # per semester (D8)
MAX_DAYS_AHEAD = 366  # how far ahead of today a date may be


def _check_dates(db: Session, semester, *days: date) -> None:
    """Refuse dates before the semester began or more than a year ahead.

    Before its start the semester's classes never applied, so a change there
    could only be a mistake; the upper bound keeps typos such as 2072 out.
    """
    tz = ZoneInfo(semester.timezone)
    first = semester.started_at.astimezone(tz).date()
    today = db.scalar(select(func.now())).astimezone(tz).date()
    for day in days:
        if day < first:
            raise error(422, "date_before_semester")
        if day > today + timedelta(days=MAX_DAYS_AHEAD):
            raise error(422, "date_too_far_ahead")


def _class_in(db: Session, semester_id: uuid.UUID, class_id: uuid.UUID):
    row = db.scalar(
        select(TimetableClass).where(
            TimetableClass.id == class_id, TimetableClass.semester_id == semester_id
        )
    )
    if row is None:
        raise error(404, "class_not_found")
    return row


# --- Cancellations -----------------------------------------------------------


def list_cancellations(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID
) -> list[CancellationOut]:
    semester = get_owned(db, me, semester_id)
    rows = db.execute(
        select(ClassCancellation.class_id, ClassCancellation.local_date)
        .join(TimetableClass, TimetableClass.id == ClassCancellation.class_id)
        .where(TimetableClass.semester_id == semester.id)
        .order_by(ClassCancellation.local_date, ClassCancellation.class_id)
    )
    return [CancellationOut(class_id=c, date=d) for c, d in rows]


def cancel(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    class_id: uuid.UUID,
    day: date,
) -> None:
    """Cancel one class on one date. Repeating it changes nothing."""
    semester = get_active_owned(db, me, semester_id)
    lesson = _class_in(db, semester.id, class_id)
    if day.isoweekday() != lesson.weekday:
        raise error(422, "not_class_weekday")
    _check_dates(db, semester, day)
    if db.get(ClassCancellation, (class_id, day)) is None:
        count = db.scalar(
            select(func.count())
            .select_from(ClassCancellation)
            .join(TimetableClass, TimetableClass.id == ClassCancellation.class_id)
            .where(TimetableClass.semester_id == semester.id)
        )
        if count >= MAX_CANCELLATIONS:
            raise error(409, "too_many_cancellations")
        db.add(ClassCancellation(class_id=class_id, local_date=day))
    db.commit()


def uncancel(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    class_id: uuid.UUID,
    day: date,
) -> None:
    """Restore one class on one date. Restoring twice changes nothing."""
    semester = get_active_owned(db, me, semester_id)
    _class_in(db, semester.id, class_id)
    db.execute(
        delete(ClassCancellation).where(
            ClassCancellation.class_id == class_id, ClassCancellation.local_date == day
        )
    )
    db.commit()


# --- Holidays ----------------------------------------------------------------


def _holiday_out(row: AcademicHoliday) -> HolidayOut:
    return HolidayOut(
        id=row.id, first_day=row.first_day, last_day=row.last_day, label=row.label
    )


def list_holidays(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID
) -> list[HolidayOut]:
    semester = get_owned(db, me, semester_id)
    rows = db.scalars(
        select(AcademicHoliday)
        .where(AcademicHoliday.semester_id == semester.id)
        .order_by(AcademicHoliday.first_day, AcademicHoliday.id)
    )
    return [_holiday_out(row) for row in rows]


def add_holiday(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, body: HolidayIn
) -> HolidayOut:
    semester = get_active_owned(db, me, semester_id)
    _check_dates(db, semester, body.first_day, body.last_day)
    count = db.scalar(
        select(func.count())
        .select_from(AcademicHoliday)
        .where(AcademicHoliday.semester_id == semester.id)
    )
    if count >= MAX_HOLIDAYS:
        raise error(409, "too_many_holidays")
    row = AcademicHoliday(
        semester_id=semester.id,
        first_day=body.first_day,
        last_day=body.last_day,
        label=body.label,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _holiday_out(row)


def _holiday_in(
    db: Session, semester_id: uuid.UUID, holiday_id: uuid.UUID
) -> AcademicHoliday:
    row = db.scalar(
        select(AcademicHoliday).where(
            AcademicHoliday.id == holiday_id, AcademicHoliday.semester_id == semester_id
        )
    )
    if row is None:
        raise error(404, "holiday_not_found")
    return row


def replace_holiday(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    holiday_id: uuid.UUID,
    body: HolidayIn,
) -> HolidayOut:
    semester = get_active_owned(db, me, semester_id)
    row = _holiday_in(db, semester.id, holiday_id)
    _check_dates(db, semester, body.first_day, body.last_day)
    row.first_day, row.last_day, row.label = body.first_day, body.last_day, body.label
    db.commit()
    db.refresh(row)
    return _holiday_out(row)


def delete_holiday(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, holiday_id: uuid.UUID
) -> None:
    semester = get_active_owned(db, me, semester_id)
    db.delete(_holiday_in(db, semester.id, holiday_id))
    db.commit()
