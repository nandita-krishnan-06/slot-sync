from pydantic import BaseModel, ConfigDict

from app.privacy.policy import Reason, Visibility


class PersonPrivacy(BaseModel):
    """How one person sees the caller's schedule, and why."""

    username: str
    display_name: str
    friend: bool
    override: Visibility | None
    # null when this person currently has no access (no relationship or a
    # block); `reason` says which.
    effective: Visibility | None
    reason: Reason


class PrivacyOut(BaseModel):
    default_visibility: Visibility
    # Current friends, plus anyone the caller has kept an override for.
    people: list[PersonPrivacy]


class PrivacyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    default_visibility: Visibility


class OverrideUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visibility: Visibility
