import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, status

from app.db.session import DbSession
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store
from app.timetable import day, day_changes, exams, service, sharing
from app.timetable.rules import timezone_names
from app.timetable.schemas import (
    CancellationOut,
    ClassesUpdate,
    ConfirmBody,
    ExamPeriodIn,
    ExamPeriodUpdate,
    ExamsUpdate,
    ExamTimetable,
    HolidayIn,
    HolidayOut,
    MyDay,
    MyTimetable,
    PersonTimetable,
    SemesterCreate,
    SemesterOut,
    SemesterTimetable,
    SemesterUpdate,
)

router = APIRouter(
    prefix="/api/v1", tags=["timetable"], dependencies=[Depends(no_store)]
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
NOT_FOUND = {404: {"description": "semester_not_found (also someone else's)"}}
ENDED = {409: {"description": "semester_ended (ended semesters are read-only)"}}


@router.get("/me/timetable", response_model=MyTimetable, responses=COMMON)
def read_my_timetable(me: RequireProfile, db: DbSession) -> MyTimetable:
    """The caller's active semester and its classes, or no semester."""
    return service.my_timetable(db, me.user_id)


@router.get("/me/semesters", response_model=list[SemesterOut], responses=COMMON)
def list_my_semesters(me: RequireProfile, db: DbSession) -> list[SemesterOut]:
    """All of the caller's semesters, including ended ones, newest first."""
    return service.list_semesters(db, me.user_id)


@router.post(
    "/me/semesters",
    response_model=SemesterTimetable,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | {
        409: {"description": "semester_active or semester_number_taken"},
        422: {"description": "invalid body"},
    },
)
def create_semester(
    body: SemesterCreate, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """Start a semester. With `end_current`, the active one ends in the same
    transaction (Start next semester); without it, an active semester is a 409.
    """
    semester = service.create_semester(db, me.user_id, body)
    return service.timetable_of(db, semester)


@router.get(
    "/me/semesters/{semester_id}",
    response_model=SemesterTimetable,
    responses=COMMON | NOT_FOUND,
)
def read_semester(
    semester_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """One of the caller's semesters, active or ended, with its classes."""
    return service.read_semester(db, me.user_id, semester_id)


@router.patch(
    "/me/semesters/{semester_id}",
    response_model=SemesterTimetable,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_version"},
        422: {"description": "invalid body"},
    },
)
def update_semester(
    semester_id: uuid.UUID, body: SemesterUpdate, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """Change the semester's time zone. Classes keep their wall-clock times;
    a real change invalidates readiness. `base_version` must be current."""
    semester = service.change_timezone(
        db, me.user_id, semester_id, body.timezone, body.base_version
    )
    return service.timetable_of(db, semester)


@router.post(
    "/me/semesters/{semester_id}/end",
    response_model=SemesterTimetable,
    responses=COMMON | NOT_FOUND | ENDED,
)
def end_semester(
    semester_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """End the active semester. It becomes read-only and stays listed."""
    semester = service.end_semester(db, me.user_id, semester_id)
    return service.timetable_of(db, semester)


@router.delete(
    "/me/semesters/{semester_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND,
)
def delete_semester(semester_id: uuid.UUID, me: RequireProfile, db: DbSession):
    """Delete a semester and all its classes."""
    service.delete_semester(db, me.user_id, semester_id)


@router.put(
    "/me/semesters/{semester_id}/classes",
    response_model=SemesterTimetable,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_version"},
        422: {
            "description": "classes_overlap (with overlapping position pairs), "
            "unknown_class, duplicate_class_id or invalid body"
        },
    },
)
def save_classes(
    semester_id: uuid.UUID, body: ClassesUpdate, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """Replace the week's classes atomically, optionally confirming them.

    Subject and classroom edits keep readiness; any change to weekdays or
    times invalidates it unless `confirm` is set.
    """
    semester = service.replace_classes(db, me.user_id, semester_id, body)
    return service.timetable_of(db, semester)


@router.post(
    "/me/semesters/{semester_id}/confirm",
    response_model=SemesterTimetable,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_revision"},
        422: {"description": "invalid body"},
    },
)
def confirm_timetable(
    semester_id: uuid.UUID, body: ConfirmBody, me: RequireProfile, db: DbSession
) -> SemesterTimetable:
    """Confirm the timetable as complete, including a genuinely empty one."""
    semester = service.confirm(db, me.user_id, semester_id, body.revision)
    return service.timetable_of(db, semester)


# --- Cancellations and holidays (Task 029b) ---------------------------------

CLASS_NOT_FOUND = {
    404: {"description": "semester_not_found or class_not_found (not in it)"}
}
DATE_RULES = "date_before_semester, date_too_far_ahead (more than 366 days from today)"


@router.get(
    "/me/semesters/{semester_id}/cancellations",
    response_model=list[CancellationOut],
    responses=COMMON | NOT_FOUND,
)
def list_cancellations(
    semester_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> list[CancellationOut]:
    """Every cancelled class date in the semester, by date."""
    return day_changes.list_cancellations(db, me.user_id, semester_id)


@router.put(
    "/me/semesters/{semester_id}/cancellations/{class_id}/{local_date}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON
    | CLASS_NOT_FOUND
    | ENDED
    | {
        409: {"description": "semester_ended or too_many_cancellations (200)"},
        422: {"description": f"not_class_weekday, {DATE_RULES}"},
    },
)
def cancel_class(
    semester_id: uuid.UUID,
    class_id: uuid.UUID,
    local_date: date,
    me: RequireProfile,
    db: DbSession,
):
    """Cancel one class on one local date. The weekly class is unchanged and
    readiness is kept. Repeating the request changes nothing."""
    day_changes.cancel(db, me.user_id, semester_id, class_id, local_date)


@router.delete(
    "/me/semesters/{semester_id}/cancellations/{class_id}/{local_date}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | CLASS_NOT_FOUND | ENDED,
)
def restore_class(
    semester_id: uuid.UUID,
    class_id: uuid.UUID,
    local_date: date,
    me: RequireProfile,
    db: DbSession,
):
    """Undo a cancellation. Restoring a class that was not cancelled changes
    nothing."""
    day_changes.uncancel(db, me.user_id, semester_id, class_id, local_date)


HOLIDAY_NOT_FOUND = {404: {"description": "semester_not_found or holiday_not_found"}}


@router.get(
    "/me/semesters/{semester_id}/holidays",
    response_model=list[HolidayOut],
    responses=COMMON | NOT_FOUND,
)
def list_holidays(
    semester_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> list[HolidayOut]:
    """The semester's personal academic holidays, by first day."""
    return day_changes.list_holidays(db, me.user_id, semester_id)


@router.post(
    "/me/semesters/{semester_id}/holidays",
    response_model=HolidayOut,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {"description": "semester_ended or too_many_holidays (50)"},
        422: {"description": f"{DATE_RULES} or invalid body"},
    },
)
def add_holiday(
    semester_id: uuid.UUID, body: HolidayIn, me: RequireProfile, db: DbSession
) -> HolidayOut:
    """Add a holiday: regular classes do not meet on its dates. Exams and
    private blocks still apply, and readiness is kept."""
    return day_changes.add_holiday(db, me.user_id, semester_id, body)


@router.put(
    "/me/semesters/{semester_id}/holidays/{holiday_id}",
    response_model=HolidayOut,
    responses=COMMON
    | HOLIDAY_NOT_FOUND
    | ENDED
    | {422: {"description": f"{DATE_RULES} or invalid body"}},
)
def replace_holiday(
    semester_id: uuid.UUID,
    holiday_id: uuid.UUID,
    body: HolidayIn,
    me: RequireProfile,
    db: DbSession,
) -> HolidayOut:
    """Change a holiday's dates or label."""
    return day_changes.replace_holiday(db, me.user_id, semester_id, holiday_id, body)


@router.delete(
    "/me/semesters/{semester_id}/holidays/{holiday_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | HOLIDAY_NOT_FOUND | ENDED,
)
def delete_holiday(
    semester_id: uuid.UUID, holiday_id: uuid.UUID, me: RequireProfile, db: DbSession
):
    """Delete a holiday."""
    day_changes.delete_holiday(db, me.user_id, semester_id, holiday_id)


# --- Exam periods and exams (Task 029c) --------------------------------------

PERIOD_NOT_FOUND = {404: {"description": "semester_not_found or exam_period_not_found"}}
PERIODS = "/me/semesters/{semester_id}/exam-periods"


@router.get(PERIODS, response_model=list[ExamTimetable], responses=COMMON | NOT_FOUND)
def list_exam_periods(
    semester_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> list[ExamTimetable]:
    """The semester's exam periods with their exams, in date order."""
    return exams.list_periods(db, me.user_id, semester_id)


@router.post(
    PERIODS,
    response_model=ExamTimetable,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {"description": "semester_ended or too_many_exam_periods (4)"},
        422: {"description": f"exam_periods_overlap, {DATE_RULES} or invalid body"},
    },
)
def create_exam_period(
    semester_id: uuid.UUID, body: ExamPeriodIn, me: RequireProfile, db: DbSession
) -> ExamTimetable:
    """Add an exam period. Inside it, exams replace regular classes. Its exam
    list starts empty and unconfirmed."""
    period = exams.create_period(db, me.user_id, semester_id, body)
    return exams.timetable_of(db, period)


@router.get(
    PERIODS + "/{period_id}",
    response_model=ExamTimetable,
    responses=COMMON | PERIOD_NOT_FOUND,
)
def read_exam_period(
    semester_id: uuid.UUID, period_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> ExamTimetable:
    """One exam period and its exams."""
    return exams.read_period(db, me.user_id, semester_id, period_id)


@router.patch(
    PERIODS + "/{period_id}",
    response_model=ExamTimetable,
    responses=COMMON
    | PERIOD_NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_version"},
        422: {
            "description": "exam_periods_overlap, exams_outside_period (with "
            f"positions), {DATE_RULES} or invalid body"
        },
    },
)
def update_exam_period(
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    body: ExamPeriodUpdate,
    me: RequireProfile,
    db: DbSession,
) -> ExamTimetable:
    """Move the period's start or end. A real change invalidates exam
    readiness. Refused if a saved exam would fall outside."""
    period = exams.update_period(db, me.user_id, semester_id, period_id, body)
    return exams.timetable_of(db, period)


@router.delete(
    PERIODS + "/{period_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | PERIOD_NOT_FOUND | ENDED,
)
def delete_exam_period(
    semester_id: uuid.UUID, period_id: uuid.UUID, me: RequireProfile, db: DbSession
):
    """Delete an exam period and its exams."""
    exams.delete_period(db, me.user_id, semester_id, period_id)


@router.put(
    PERIODS + "/{period_id}/exams",
    response_model=ExamTimetable,
    responses=COMMON
    | PERIOD_NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_version"},
        422: {
            "description": "exams_overlap (with position pairs), "
            "exams_outside_period (with positions), unknown_exam, "
            "duplicate_exam_id or invalid body"
        },
    },
)
def save_exams(
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    body: ExamsUpdate,
    me: RequireProfile,
    db: DbSession,
) -> ExamTimetable:
    """Replace the period's exams atomically, optionally confirming them.
    Subject and room edits keep exam readiness; date or time changes do not.
    The regular week's readiness is never affected."""
    period = exams.replace_exams(db, me.user_id, semester_id, period_id, body)
    return exams.timetable_of(db, period)


@router.post(
    PERIODS + "/{period_id}/confirm",
    response_model=ExamTimetable,
    responses=COMMON
    | PERIOD_NOT_FOUND
    | {
        409: {"description": "semester_ended or stale_revision"},
        422: {"description": "invalid body"},
    },
)
def confirm_exams(
    semester_id: uuid.UUID,
    period_id: uuid.UUID,
    body: ConfirmBody,
    me: RequireProfile,
    db: DbSession,
) -> ExamTimetable:
    """Confirm the exam list as complete, including an empty one."""
    period = exams.confirm(db, me.user_id, semester_id, period_id, body.revision)
    return exams.timetable_of(db, period)


@router.get("/me/day", response_model=MyDay, responses=COMMON)
def read_my_day(
    me: RequireProfile,
    db: DbSession,
    on: Annotated[date | None, Query(alias="date")] = None,
) -> MyDay:
    """The caller's own day as it will really happen, for Home's Today list:
    classes after cancellations, holidays and exam periods, exams, and the
    caller's private blocks with their labels. Defaults to today in the
    active semester's zone. Owner-only."""
    return day.my_day(db, me.user_id, on)


@router.get("/timezones", response_model=list[str], responses=COMMON)
def list_timezones(_: RequireProfile) -> list[str]:
    """IANA time zone names a semester may use, sorted."""
    return list(timezone_names())


@router.get(
    "/people/{username}/timetable",
    response_model=PersonTimetable,
    responses=COMMON
    | {
        403: {"description": "profile_required or no_relationship"},
        404: {"description": "person_not_found (also when blocked either way)"},
    },
)
def read_person_timetable(
    username: Annotated[str, Path(min_length=1, max_length=64)],
    me: RequireProfile,
    db: DbSession,
) -> PersonTimetable:
    """Another person's active timetable at the level their privacy allows.

    `visibility` says which shape came back. Availability-only responses
    carry weekdays and times only: no subject, classroom or semester number.
    These are regular weekly classes, not a free-time check.
    """
    return sharing.person_timetable(db, me.user_id, username)
