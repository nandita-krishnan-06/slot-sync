"""Request and response shapes for invitation links.

Tokens travel in request bodies, never in API paths, so they stay out of
access logs and proxies' URL records. The web page that opens a link
(/invite/<token>) necessarily has the token in its own address.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.invites.presets import (
    DEFAULT_EXPIRES_IN,
    DEFAULT_PERSONAL_EXPIRES_IN,
    ExpiresIn,
    MaxUses,
    PersonalExpiresIn,
)
from app.relationships.schemas import PersonCard, PersonSummary


class InviteCreate(BaseModel):
    """Body of POST /api/v1/groups/{group_id}/invites. Owner only (D2)."""

    model_config = ConfigDict(extra="forbid")

    expires_in: ExpiresIn = DEFAULT_EXPIRES_IN
    # null means no limit beyond the group's member limit.
    max_uses: MaxUses | None = None


class InviteOut(BaseModel):
    """An active group link, shown to every member so they can share it."""

    id: uuid.UUID
    token: str
    expires_at: datetime | None
    max_uses: int | None
    uses: int
    created_at: datetime


class InviteToken(BaseModel):
    """Body of POST /api/v1/invites/preview and /accept."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=1, max_length=64)


class GroupInvitePreview(BaseModel):
    """What a signed-in person sees before joining a group (decision D6).

    Never the roster, the member count or anyone's schedule (INV-01, AC-04).
    `invited_by` is null when that person has blocked the viewer.
    """

    kind: Literal["group"] = "group"
    group_name: str
    invited_by: PersonSummary | None
    expires_at: datetime | None
    already_member: bool


class PersonalInvitePreview(BaseModel):
    """A personal link shows its owner's public card and your relationship.

    Accepting sends a friend request; friendship still needs their accept
    (REL-01).
    """

    kind: Literal["personal"] = "personal"
    person: PersonCard
    expires_at: datetime | None


InvitePreview = Annotated[
    GroupInvitePreview | PersonalInvitePreview, Field(discriminator="kind")
]


class GroupInviteAccepted(BaseModel):
    kind: Literal["group"] = "group"
    group_id: uuid.UUID
    # True when the caller was already a member: nothing changed, no use spent.
    already_member: bool


class PersonalInviteAccepted(BaseModel):
    """The caller's relationship with the link's owner after accepting.

    Usually `outgoing_request`. If they had already asked the caller, it is
    `incoming_request` and the caller can accept theirs (decision 061).
    """

    kind: Literal["personal"] = "personal"
    person: PersonCard


InviteAccepted = Annotated[
    GroupInviteAccepted | PersonalInviteAccepted, Field(discriminator="kind")
]


class PersonalInviteCreate(BaseModel):
    """Body of POST /api/v1/me/invite. Replaces any current personal link."""

    model_config = ConfigDict(extra="forbid")

    # null means the link never expires; it can still be replaced or withdrawn.
    expires_in: PersonalExpiresIn | None = DEFAULT_PERSONAL_EXPIRES_IN
