"""Request and response shapes for profiles, with boundary validation.

Validation here gives clear field errors; the database constraints in
app/profiles/models.py enforce the same rules as a last line of defence.
"""

import re
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    model_validator,
)

USERNAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,23}$")

# Names that could be mistaken for the service, staff or app routes.
RESERVED_USERNAMES = frozenset(
    {
        "admin",
        "administrator",
        "api",
        "app",
        "auth",
        "help",
        "home",
        "login",
        "logout",
        "moderator",
        "null",
        "onboarding",
        "privacy",
        "profile",
        "root",
        "security",
        "settings",
        "signin",
        "signup",
        "slotsync",
        "staff",
        "support",
        "system",
        "undefined",
    }
)

# Graduation years accepted from users. The database allows 2000 to 2100;
# the API is stricter so typos such as 2207 are caught.
GRADUATION_YEARS_BACK = 10
GRADUATION_YEARS_AHEAD = 8


def _clean_text(value: object) -> object:
    """Trim and NFC-normalise text so equal-looking input is stored equally."""
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value.strip())
    return value


def _blank_to_none(value: object) -> object:
    value = _clean_text(value)
    return None if value == "" else value


def _length(low: int, high: int):
    def check(value: str | None) -> str | None:
        if value is None:
            return value
        if not low <= len(value) <= high:
            raise ValueError(f"must be {low} to {high} characters")
        if any(unicodedata.category(ch) == "Cc" for ch in value):
            raise ValueError("must not contain control characters")
        return value

    return check


def _username(value: str) -> str:
    if not USERNAME_RE.fullmatch(value):
        raise ValueError(
            "must be 3 to 24 characters: lowercase letters, digits and underscores, "
            "starting with a letter"
        )
    if value in RESERVED_USERNAMES:
        raise ValueError("is reserved")
    return value


def _graduation_year(value: int | None) -> int | None:
    if value is None:
        return value
    this_year = datetime.now(UTC).year
    low, high = this_year - GRADUATION_YEARS_BACK, this_year + GRADUATION_YEARS_AHEAD
    if not low <= value <= high:
        raise ValueError(f"must be between {low} and {high}")
    return value


DisplayName = Annotated[
    str, BeforeValidator(_clean_text), AfterValidator(_length(1, 60))
]
Username = Annotated[
    str,
    BeforeValidator(lambda v: _clean_text(v).lower() if isinstance(v, str) else v),
    AfterValidator(_username),
]
CustomUniversity = Annotated[
    str | None, BeforeValidator(_blank_to_none), AfterValidator(_length(2, 120))
]
OptionalDetail = Annotated[
    str | None, BeforeValidator(_blank_to_none), AfterValidator(_length(1, 80))
]
GraduationYear = Annotated[int | None, AfterValidator(_graduation_year)]


class ProfileCreate(BaseModel):
    """Body of POST /api/v1/me/profile, sent once at the end of onboarding."""

    model_config = ConfigDict(extra="forbid")

    display_name: DisplayName
    username: Username
    university_id: uuid.UUID | None = None
    custom_university: CustomUniversity = None
    degree: OptionalDetail = None
    department: OptionalDetail = None
    graduation_year: GraduationYear = None

    @model_validator(mode="after")
    def exactly_one_university(self) -> Self:
        if (self.university_id is None) == (self.custom_university is None):
            raise ValueError(
                "choose a university from the list or enter one, but not both"
            )
        return self


class ProfileUpdate(BaseModel):
    """Body of PATCH /api/v1/me/profile. Only fields that are sent change.

    `username` is deliberately absent: usernames are permanent (decision D3),
    and extra="forbid" turns any attempt to send one into a 422.
    """

    model_config = ConfigDict(extra="forbid")

    display_name: DisplayName | None = None
    university_id: uuid.UUID | None = None
    custom_university: CustomUniversity = None
    degree: OptionalDetail = None
    department: OptionalDetail = None
    graduation_year: GraduationYear = None

    @model_validator(mode="after")
    def check_fields(self) -> Self:
        sent = self.model_fields_set
        if "display_name" in sent and self.display_name is None:
            raise ValueError("display_name cannot be removed")
        changes_university = bool({"university_id", "custom_university"} & sent)
        if changes_university and (
            (self.university_id is None) == (self.custom_university is None)
        ):
            raise ValueError(
                "choose a university from the list or enter one, but not both"
            )
        return self


class UniversityRef(BaseModel):
    """The profile's university. `id` is null for a custom entry."""

    id: uuid.UUID | None
    name: str


class ProfileResponse(BaseModel):
    username: str
    display_name: str
    university: UniversityRef
    degree: str | None
    department: str | None
    graduation_year: int | None
    # A signed URL for the caller's own photo, or null (Task 033 D4).
    photo_url: str | None = None
    created_at: datetime
    updated_at: datetime
