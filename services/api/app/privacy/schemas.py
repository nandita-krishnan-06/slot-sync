import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.privacy.policy import Reason, Visibility


class PersonPrivacy(BaseModel):
    """How one person sees the caller's schedule, and why."""

    username: str
    display_name: str
    friend: bool
    # How many groups the caller and this person are both in.
    shared_groups: int
    override: Visibility | None
    # null when this person currently has no access (no relationship or a
    # block); `reason` says which.
    effective: Visibility | None
    reason: Reason


class GroupPrivacy(BaseModel):
    """The caller's setting for one of their groups. null inherits the default."""

    id: uuid.UUID
    name: str
    visibility: Visibility | None


class PrivacyOut(BaseModel):
    default_visibility: Visibility
    # Who sees the caller's profile photo (Task 033 decision D3).
    photo_visibility: Literal["everyone", "friends", "no_one"]
    # The caller's groups and what each sees of them.
    groups: list[GroupPrivacy]
    # Friends, people sharing a group, and anyone the caller has kept an
    # override for.
    people: list[PersonPrivacy]


class PrivacyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    default_visibility: Visibility


class OverrideUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visibility: Visibility


class GroupVisibilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visibility: Visibility
