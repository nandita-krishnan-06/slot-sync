"""Exam periods and exam timetables (Task 029c; TT-06, decisions 031, 040).

A semester may have up to 4 exam periods (mid-semester and end-semester
exams, Task 029 decision D3) that never overlap. Inside a period the exam
timetable replaces the regular week, whether or not it is confirmed (D4).

Each period's exam list has its own readiness, built like the week's (074,
D5): `revision` rises when availability changes (an exam added, removed or
moved, the period's boundaries, or the semester's zone), confirming records
the revision the owner saw, and `version` catches stale tabs. Editing exams
never touches the regular week's readiness, and the reverse (AC-29).

Every write locks the owner's active semester first, so limits, overlap
checks and version checks see one writer at a time. Ended semesters are
read-only (071).
"""

import uuid

from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.timetable.day_changes import check_dates
from app.timetable.models import Exam, ExamPeriod, Semester
from app.timetable.rules import format_hhmm, parse_hhmm, wall_minute
from app.timetable.schemas import (
    ExamOut,
    ExamPeriodIn,
    ExamPeriodOut,
    ExamPeriodUpdate,
    ExamsUpdate,
    ExamTimetable,
)
from app.timetable.service import _clock, error, get_active_owned, get_owned

MAX_EXAM_PERIODS = 4  # per semester (Task 029 decision D3)
PERIODS_OVERLAP = "ex_exam_periods_no_overlap"

Span = tuple[int, int]  # wall minutes, half-open


def _span(period: ExamPeriod) -> Span:
    return (
        wall_minute(period.start_date, period.start_minute),
        wall_minute(period.end_date, period.end_minute),
    )


def _overlap(a: Span, b: Span) -> bool:
    return a[0] < b[1] and b[0] < a[1]


def _period_out(period: ExamPeriod) -> ExamPeriodOut:
    return ExamPeriodOut(
        id=period.id,
        start_date=period.start_date,
        start=format_hhmm(period.start_minute),
        end_date=period.end_date,
        end=format_hhmm(period.end_minute),
        revision=period.revision,
        version=period.version,
        confirmed_revision=period.confirmed_revision,
        confirmed_at=period.confirmed_at,
        ready=period.confirmed_revision == period.revision,
    )


def _exams(db: Session, period_id: uuid.UUID) -> list[Exam]:
    return list(
        db.scalars(
            select(Exam)
            .where(Exam.period_id == period_id)
            .order_by(Exam.local_date, Exam.start_minute, Exam.id)
        )
    )


def timetable_of(db: Session, period: ExamPeriod) -> ExamTimetable:
    return ExamTimetable(
        period=_period_out(period),
        exams=[
            ExamOut(
                id=row.id,
                date=row.local_date,
                start=format_hhmm(row.start_minute),
                end=format_hhmm(row.end_minute),
                subject=row.subject,
                room=row.room,
            )
            for row in _exams(db, period.id)
        ],
    )


def _periods(db: Session, semester_id: uuid.UUID) -> list[ExamPeriod]:
    return list(
        db.scalars(
            select(ExamPeriod)
            .where(ExamPeriod.semester_id == semester_id)
            .order_by(ExamPeriod.start_date, ExamPeriod.start_minute, ExamPeriod.id)
        )
    )


def _period_in(db: Session, semester_id: uuid.UUID, period_id: uuid.UUID) -> ExamPeriod:
    period = db.scalar(
        select(ExamPeriod).where(
            ExamPeriod.id == period_id, ExamPeriod.semester_id == semester_id
        )
    )
    if period is None:
        raise error(404, "exam_period_not_found")
    return period


def _check_boundaries(
    db: Session,
    semester: Semester,
    body: ExamPeriodIn,
    *,
    except_id: uuid.UUID | None = None,
) -> None:
    check_dates(db, semester, body.start_date, body.end_date)
    span = (body.start_at, body.end_at)
    for other in _periods(db, semester.id):
        if other.id != except_id and _overlap(span, _span(other)):
            raise error(422, "exam_periods_overlap")


def _commit(db: Session) -> None:
    """Commit, turning a lost overlap race into the same 422 as the check."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        if constraint == PERIODS_OVERLAP:
            raise error(422, "exam_periods_overlap") from exc
        raise


# --- Periods -------------------------------------------------------------


def list_periods(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID
) -> list[ExamTimetable]:
    semester = get_owned(db, me, semester_id)
    return [timetable_of(db, period) for period in _periods(db, semester.id)]


def read_period(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, period_id: uuid.UUID
) -> ExamTimetable:
    semester = get_owned(db, me, semester_id)
    return timetable_of(db, _period_in(db, semester.id, period_id))


def create_period(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, body: ExamPeriodIn
) -> ExamPeriod:
    semester = get_active_owned(db, me, semester_id)
    count = db.scalar(
        select(func.count())
        .select_from(ExamPeriod)
        .where(ExamPeriod.semester_id == semester.id)
    )
    if count >= MAX_EXAM_PERIODS:
        raise error(409, "too_many_exam_periods")
    _check_boundaries(db, semester, body)
    period = ExamPeriod(
        semester_id=semester.id,
        start_date=body.start_date,
        start_minute=parse_hhmm(body.start),
        end_date=body.end_date,
        end_minute=parse_hhmm(body.end),
    )
    db.add(period)
    _commit(db)
    db.refresh(period)
    return period


def _check_version(period: ExamPeriod, base: int) -> None:
    if period.version != base:
        raise error(409, "stale_version")


def _invalidate(period: ExamPeriod) -> None:
    period.revision += 1
    period.version += 1
    period.updated_at = func.now()


def update_period(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    body: ExamPeriodUpdate,
) -> ExamPeriod:
    """Move a period's boundaries. Refused if an exam would fall outside."""
    semester = get_active_owned(db, me, semester_id)
    period = _period_in(db, semester.id, period_id)
    _check_version(period, body.base_version)
    _check_boundaries(db, semester, body, except_id=period.id)
    new = (body.start_at, body.end_at)
    outside = [
        position
        for position, row in enumerate(_exams(db, period.id))
        if not _inside(_exam_span(row), new)
    ]
    if outside:
        raise _outside(outside)
    if new != _span(period):
        period.start_date, period.start_minute = body.start_date, parse_hhmm(body.start)
        period.end_date, period.end_minute = body.end_date, parse_hhmm(body.end)
        _invalidate(period)
    _commit(db)
    db.refresh(period)
    return period


def delete_period(
    db: Session, me: uuid.UUID, semester_id: uuid.UUID, period_id: uuid.UUID
) -> None:
    semester = get_active_owned(db, me, semester_id)
    db.delete(_period_in(db, semester.id, period_id))  # exams go with it
    db.commit()


# --- Exams ---------------------------------------------------------------


def _exam_span(row: Exam) -> Span:
    return (
        wall_minute(row.local_date, row.start_minute),
        wall_minute(row.local_date, row.end_minute),
    )


def _inside(span: Span, period: Span) -> bool:
    return period[0] <= span[0] and span[1] <= period[1]


def _outside(positions: list[int]) -> HTTPException:
    return HTTPException(
        status_code=422,
        detail={"code": "exams_outside_period", "exams": positions},
    )


def replace_exams(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    body: ExamsUpdate,
) -> ExamPeriod:
    """Save the period's whole exam list atomically, optionally confirming it.

    Works like the week's save (075): exams sent with an id are updated in
    place, new ones are added, the rest deleted. Every exam must lie inside
    the period and none may overlap; otherwise nothing is written. Only a
    change to the exams' dates or times raises `revision`.
    """
    semester = get_active_owned(db, me, semester_id)
    period = _period_in(db, semester.id, period_id)
    _check_version(period, body.base_version)

    sent_ids = [e.id for e in body.exams if e.id is not None]
    if len(sent_ids) != len(set(sent_ids)):
        raise error(422, "duplicate_exam_id")
    existing = {row.id: row for row in _exams(db, period.id)}
    if any(exam_id not in existing for exam_id in sent_ids):
        raise error(422, "unknown_exam")

    spans = [e.span for e in body.exams]
    outside = [i for i, span in enumerate(spans) if not _inside(span, _span(period))]
    if outside:
        raise _outside(outside)
    pairs = [
        [i, j]
        for i in range(len(spans))
        for j in range(i + 1, len(spans))
        if _overlap(spans[i], spans[j])
    ]
    if pairs:
        raise HTTPException(
            status_code=422, detail={"code": "exams_overlap", "overlaps": pairs}
        )

    old_spans = sorted(_exam_span(row) for row in existing.values())
    # Two exams may trade times within one save; check overlap at commit.
    db.execute(text("SET CONSTRAINTS app.ex_exams_no_overlap DEFERRED"))
    kept = set(sent_ids)
    changed = False
    for exam_id, row in existing.items():
        if exam_id not in kept:
            db.delete(row)
            changed = True
    for item in body.exams:
        values = (
            item.date,
            parse_hhmm(item.start),
            parse_hhmm(item.end),
            item.subject,
            item.room,
        )
        if item.id is None:
            db.add(
                Exam(
                    period_id=period.id,
                    local_date=values[0],
                    start_minute=values[1],
                    end_minute=values[2],
                    subject=values[3],
                    room=values[4],
                )
            )
            changed = True
        else:
            row = existing[item.id]
            current = (
                row.local_date,
                row.start_minute,
                row.end_minute,
                row.subject,
                row.room,
            )
            if current != values:
                (
                    row.local_date,
                    row.start_minute,
                    row.end_minute,
                    row.subject,
                    row.room,
                ) = values
                changed = True

    if changed:
        period.version += 1
        period.updated_at = func.now()
        if sorted(spans) != old_spans:
            period.revision += 1
    if body.confirm:
        _confirm(db, period)
    db.commit()
    db.refresh(period)
    return period


def _confirm(db: Session, period: ExamPeriod) -> None:
    if period.confirmed_revision != period.revision:
        moment = _clock(db)
        period.confirmed_revision = period.revision
        period.confirmed_at = moment


def confirm(
    db: Session,
    me: uuid.UUID,
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    revision: int,
) -> ExamPeriod:
    """Declare the exam list complete as the owner saw it, even when empty."""
    semester = get_active_owned(db, me, semester_id)
    period = _period_in(db, semester.id, period_id)
    if period.revision != revision:
        raise error(409, "stale_revision")
    _confirm(db, period)
    db.commit()
    db.refresh(period)
    return period
