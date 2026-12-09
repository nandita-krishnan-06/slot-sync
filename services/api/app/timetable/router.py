import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path, status

from app.db.session import DbSession
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store
from app.timetable import service, sharing
from app.timetable.rules import timezone_names
from app.timetable.schemas import (
    ClassesUpdate,
    ConfirmBody,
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
