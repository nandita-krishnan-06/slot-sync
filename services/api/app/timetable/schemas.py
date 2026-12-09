"""Request and response shapes for the owner's own timetable.

Times travel as 'HH:MM' strings in the semester's own time zone, never as
UTC: a weekly timetable is a wall-clock document (Task 026 decision D2).
Another person's timetable uses separate models (026e), so fields the viewer
may not see are absent from the schema rather than merely left empty.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.timetable.models import DEFAULT_TIMEZONE
from app.timetable.rules import is_timezone

SemesterStatus = Literal["active", "ended"]


def _timezone(value: str) -> str:
    if not is_timezone(value):
        raise ValueError("must be an IANA time zone name such as Asia/Kolkata")
    return value


TimeZoneName = Annotated[str, Field(max_length=64), AfterValidator(_timezone)]


class SemesterCreate(BaseModel):
    """Body of POST /api/v1/me/semesters."""

    model_config = ConfigDict(extra="forbid")

    year: int = Field(ge=1, le=6)
    term: int = Field(ge=1, le=3)
    timezone: TimeZoneName = DEFAULT_TIMEZONE
    # Start the next semester: end the active one in the same transaction.
    end_current: bool = False


class SemesterUpdate(BaseModel):
    """Body of PATCH /api/v1/me/semesters/{id}. Changing the zone moves every
    class's real moments, so it invalidates readiness (decision D6)."""

    model_config = ConfigDict(extra="forbid")

    timezone: TimeZoneName
    base_version: int = Field(ge=0)


class SemesterOut(BaseModel):
    id: uuid.UUID
    number: str  # 'year-term', for example '2-1'
    year: int
    term: int
    timezone: str
    status: SemesterStatus
    started_at: datetime
    ended_at: datetime | None
    # Increases on availability-affecting changes; readiness follows it.
    revision: int
    # Increases on every saved change; send it back as base_version.
    version: int
    confirmed_revision: int | None
    confirmed_at: datetime | None
    # True when the owner confirmed the current revision as complete.
    ready: bool


class ClassOut(BaseModel):
    id: uuid.UUID
    weekday: int = Field(ge=1, le=7)  # ISO: 1 = Monday
    start: str  # 'HH:MM'
    end: str  # 'HH:MM', up to '24:00'
    subject: str
    classroom: str | None


class SemesterTimetable(BaseModel):
    """One semester and its classes, sorted by weekday then start."""

    semester: SemesterOut
    classes: list[ClassOut]


class MyTimetable(BaseModel):
    """The caller's active semester, or none, with its classes."""

    semester: SemesterOut | None
    classes: list[ClassOut]
