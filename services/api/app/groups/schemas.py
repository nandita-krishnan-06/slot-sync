"""Request and response shapes for groups.

Members are named by username, never by internal user id (decision 062).
A group's id is a random UUID: knowing it grants nothing, because every
group endpoint first checks that the caller is a member.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field

from app.profiles.schemas import _clean_text, _length

GroupName = Annotated[str, BeforeValidator(_clean_text), AfterValidator(_length(1, 60))]

Role = Literal["owner", "member"]


class GroupCreate(BaseModel):
    """Body of POST /api/v1/groups."""

    model_config = ConfigDict(extra="forbid")

    name: GroupName


class GroupUpdate(BaseModel):
    """Body of PATCH /api/v1/groups/{group_id}. Only the owner may rename."""

    model_config = ConfigDict(extra="forbid")

    name: GroupName


class GroupFace(BaseModel):
    """A member shown on a group's card: the same public card as the roster."""

    username: str
    display_name: str


class GroupSummary(BaseModel):
    """One of the caller's groups, as listed on People > Groups and Home.

    preview holds up to PREVIEW_SIZE other members, earliest joined first, so
    a card can draw their faces without a request per group. Every member can
    already read the whole roster, so it reveals nothing new.
    """

    id: uuid.UUID
    name: str
    my_role: Role
    member_count: int
    joined_at: datetime
    preview: list[GroupFace]


class GroupMemberOut(BaseModel):
    """A roster entry: only what anyone who knows a username already sees."""

    username: str
    display_name: str
    role: Role
    joined_at: datetime


class GroupDetail(BaseModel):
    """A group and its roster. Returned only to members (REL-02)."""

    id: uuid.UUID
    name: str
    my_role: Role
    created_at: datetime
    members: list[GroupMemberOut]


class OwnershipTransfer(BaseModel):
    """Body of POST /api/v1/groups/{group_id}/transfer."""

    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=64)
