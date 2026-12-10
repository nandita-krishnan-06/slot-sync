"""Request and response shapes for the owner's own timetable.

Times travel as 'HH:MM' strings in the semester's own time zone, never as
UTC: a weekly timetable is a wall-clock document (Task 026 decision D2).
Another person's timetable uses separate models (026e), so fields the viewer
may not see are absent from the schema rather than merely left empty.
"""

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    model_validator,
)

from app.profiles.schemas import _blank_to_none, _clean_text, _length
from app.timetable.models import DEFAULT_TIMEZONE, MAX_HOLIDAY_DAYS
from app.timetable.rules import Slot, is_timezone, parse_hhmm

MAX_CLASSES = 100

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


def _hhmm(value: str) -> str:
    parse_hhmm(value)  # raises ValueError with a readable message
    return value


ClockTime = Annotated[str, AfterValidator(_hhmm)]
Subject = Annotated[str, BeforeValidator(_clean_text), AfterValidator(_length(1, 80))]
Classroom = Annotated[
    str | None, BeforeValidator(_blank_to_none), AfterValidator(_length(1, 60))
]


class ClassIn(BaseModel):
    """One weekly class in a save. Send `id` to keep an existing class (so
    later cancellations still refer to it); leave it out for a new class."""

    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID | None = None
    weekday: int = Field(ge=1, le=7)  # ISO: 1 = Monday
    start: ClockTime
    end: ClockTime
    subject: Subject
    classroom: Classroom = None

    @model_validator(mode="after")
    def _starts_before_it_ends(self) -> "ClassIn":
        if parse_hhmm(self.start) >= parse_hhmm(self.end):
            raise ValueError("a class must end after it starts, on the same day")
        return self

    @property
    def slot(self) -> Slot:
        return (self.weekday, parse_hhmm(self.start), parse_hhmm(self.end))


class ClassesUpdate(BaseModel):
    """Body of PUT /api/v1/me/semesters/{id}/classes: the whole week.

    Saved atomically. With `confirm`, the saved week is also confirmed as
    complete in the same transaction (decision 040).
    """

    model_config = ConfigDict(extra="forbid")

    base_version: int = Field(ge=0)
    confirm: bool = False
    classes: list[ClassIn] = Field(max_length=MAX_CLASSES)


class ConfirmBody(BaseModel):
    """Body of POST /api/v1/me/semesters/{id}/confirm: the revision the owner
    saw and declares complete. Refused if the timetable changed since."""

    model_config = ConfigDict(extra="forbid")

    revision: int = Field(ge=0)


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


# --- Cancellations and holidays (Task 029b) -------------------------------
# Dates are local dates in the semester's time zone (Task 029 decision D12).


class CancellationOut(BaseModel):
    """Class `class_id` does not meet on `date`; the weekly rule is unchanged."""

    class_id: uuid.UUID
    date: date


HolidayLabel = Annotated[
    str | None, BeforeValidator(_blank_to_none), AfterValidator(_length(1, 80))
]


class HolidayIn(BaseModel):
    """Body of POST and PUT for a personal academic holiday: inclusive dates,
    at most 60 days, and an optional label only the owner sees."""

    model_config = ConfigDict(extra="forbid")

    first_day: date
    last_day: date
    label: HolidayLabel = None

    @model_validator(mode="after")
    def _valid_range(self) -> "HolidayIn":
        if self.last_day < self.first_day:
            raise ValueError("a holiday must end on or after its first day")
        if (self.last_day - self.first_day).days >= MAX_HOLIDAY_DAYS:
            raise ValueError(f"a holiday may last at most {MAX_HOLIDAY_DAYS} days")
        return self


class HolidayOut(BaseModel):
    id: uuid.UUID
    first_day: date
    last_day: date
    label: str | None


# --- Another person's timetable (Task 026e) -------------------------------
# Two separate models rather than one with optional fields: an
# availability-only viewer's response has no subject, classroom or semester
# number keys at all, so a bug cannot fill them in (PRIV-02, decision D14).


class SharedClassFull(BaseModel):
    weekday: int
    start: str
    end: str
    subject: str
    classroom: str | None


class SharedClassAvailability(BaseModel):
    weekday: int
    start: str
    end: str


class SharedSemesterFull(BaseModel):
    number: str
    timezone: str
    ready: bool


class SharedSemesterAvailability(BaseModel):
    # The number is left out: it reveals year of study, which decision 062
    # keeps among the profile details only friends see.
    timezone: str
    ready: bool


class PersonTimetableFull(BaseModel):
    visibility: Literal["full"] = "full"
    semester: SharedSemesterFull | None
    classes: list[SharedClassFull]


class PersonTimetableAvailability(BaseModel):
    visibility: Literal["availability"] = "availability"
    semester: SharedSemesterAvailability | None
    classes: list[SharedClassAvailability]


PersonTimetable = Annotated[
    PersonTimetableFull | PersonTimetableAvailability,
    Field(discriminator="visibility"),
]
