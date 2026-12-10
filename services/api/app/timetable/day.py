"""The owner's own day, as it will really happen (Task 029e; decision D13).

Home's Today list used to come straight from the weekly rule, so a
cancelled class or a holiday still showed up and exams did not. This reads
one local date of the caller's active semester and applies the same rules
as the availability resolver: a cancellation or holiday stops a class, an
exam period replaces classes to the minute, exams and private blocks are
on. Unlike the engine it keeps subjects and labels, because only the owner
ever sees it.

Times are wall clock in the active semester's zone (or Asia/Kolkata with no
semester). Comparing exam periods with classes in wall minutes matches the
resolver except on the rare daylight-saving day, where only the display
could differ by the length of the jump.
"""

import uuid
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.availability.localtime import wall_to_instant
from app.busy_blocks.models import BusyBlock
from app.timetable.models import (
    DEFAULT_TIMEZONE,
    MINUTES_PER_DAY,
    AcademicHoliday,
    ClassCancellation,
    Exam,
    ExamPeriod,
    Semester,
    TimetableClass,
)
from app.timetable.rules import format_hhmm, wall_minute
from app.timetable.schemas import DayExamPeriod, DayHoliday, DayItem, MyDay

Span = tuple[int, int]


def _subtract(span: Span, holes: list[Span]) -> list[Span]:
    pieces = [span]
    for low, high in holes:
        pieces = [
            part
            for start, end in pieces
            for part in ((start, min(end, low)), (max(start, high), end))
            if part[0] < part[1]
        ]
    return pieces


def _hhmm(day: date, wall: int) -> str:
    return format_hhmm(min(max(wall - wall_minute(day, 0), 0), MINUTES_PER_DAY))


def my_day(db: Session, me: uuid.UUID, day: date | None) -> MyDay:
    semester = db.scalar(
        select(Semester).where(Semester.user_id == me, Semester.ended_at.is_(None))
    )
    zone = semester.timezone if semester is not None else DEFAULT_TIMEZONE
    tz = ZoneInfo(zone)
    if day is None:
        day = db.scalar(select(func.now())).astimezone(tz).date()
    day_span = (wall_minute(day, 0), wall_minute(day, MINUTES_PER_DAY))
    items: list[DayItem] = []
    holiday = exam_period = None

    if semester is not None and day >= semester.started_at.astimezone(tz).date():
        holiday_row = db.scalar(
            select(AcademicHoliday)
            .where(
                AcademicHoliday.semester_id == semester.id,
                AcademicHoliday.first_day <= day,
                AcademicHoliday.last_day >= day,
            )
            .order_by(AcademicHoliday.first_day, AcademicHoliday.id)
            .limit(1)
        )
        if holiday_row is not None:
            holiday = DayHoliday(id=holiday_row.id, label=holiday_row.label)

        periods = [
            p
            for p in db.scalars(
                select(ExamPeriod).where(
                    ExamPeriod.semester_id == semester.id,
                    ExamPeriod.start_date <= day,
                    ExamPeriod.end_date >= day,
                )
            )
            if wall_minute(p.start_date, p.start_minute) < day_span[1]
            and wall_minute(p.end_date, p.end_minute) > day_span[0]
        ]
        exam_spans = [
            (
                wall_minute(p.start_date, p.start_minute),
                wall_minute(p.end_date, p.end_minute),
            )
            for p in periods
        ]
        if periods:
            first = min(periods, key=lambda p: (p.start_date, p.start_minute))
            exam_period = DayExamPeriod(
                id=first.id, ready=first.confirmed_revision == first.revision
            )

        cancelled = set(
            db.scalars(
                select(ClassCancellation.class_id)
                .join(TimetableClass, TimetableClass.id == ClassCancellation.class_id)
                .where(
                    TimetableClass.semester_id == semester.id,
                    ClassCancellation.local_date == day,
                )
            )
        )
        for row in db.scalars(
            select(TimetableClass).where(
                TimetableClass.semester_id == semester.id,
                TimetableClass.weekday == day.isoweekday(),
            )
        ):
            span = (
                wall_minute(day, row.start_minute),
                wall_minute(day, row.end_minute),
            )

            def item(start: int, end: int, status: str, row=row) -> DayItem:
                return DayItem(
                    kind="class",
                    id=row.id,
                    start=_hhmm(day, start),
                    end=_hhmm(day, end),
                    title=row.subject,
                    place=row.classroom,
                    status=status,
                )

            if row.id in cancelled:
                items.append(item(*span, "cancelled"))
            elif holiday is not None:
                items.append(item(*span, "holiday"))
            else:
                pieces = _subtract(span, exam_spans)
                if not pieces:
                    items.append(item(*span, "replaced_by_exams"))
                items.extend(item(start, end, "on") for start, end in pieces)

        for row in db.scalars(
            select(Exam).where(
                Exam.period_id.in_([p.id for p in periods]), Exam.local_date == day
            )
        ):
            items.append(
                DayItem(
                    kind="exam",
                    id=row.id,
                    start=format_hhmm(row.start_minute),
                    end=format_hhmm(row.end_minute),
                    title=row.subject,
                    place=row.room,
                    status="on",
                )
            )

    begins = wall_to_instant(day, 0, tz)
    ends = wall_to_instant(day + timedelta(days=1), 0, tz)
    for row in db.scalars(
        select(BusyBlock).where(
            BusyBlock.user_id == me,
            BusyBlock.starts_at < ends,
            BusyBlock.ends_at > begins,
        )
    ):
        start = max(row.starts_at, begins).astimezone(tz)
        end_instant = min(row.ends_at, ends)
        local_end = end_instant.astimezone(tz)
        end_minute = (
            MINUTES_PER_DAY
            if end_instant == ends
            else local_end.hour * 60 + local_end.minute
        )
        items.append(
            DayItem(
                kind="busy_block",
                id=row.id,
                start=format_hhmm(start.hour * 60 + start.minute),
                end=format_hhmm(end_minute),
                title=row.label,
                place=None,
                status="on",
            )
        )

    items.sort(key=lambda i: (i.start, i.end, i.kind, str(i.id)))
    return MyDay(
        date=day,
        timezone=zone,
        semester_ready=None
        if semester is None
        else semester.confirmed_revision == semester.revision,
        holiday=holiday,
        exam_period=exam_period,
        items=items,
    )
