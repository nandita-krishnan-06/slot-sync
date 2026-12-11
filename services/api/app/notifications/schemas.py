import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

EventType = Literal[
    "friend_request_received",
    "friend_request_accepted",
    "group_member_removed",
    "group_ownership_received",
    "group_deleted",
]
LinkKind = Literal["person", "requests", "group"]


class NotificationOut(BaseModel):
    """One notification as it reads now (plan D6).

    `text` is rendered on the server against current state, so the client
    never decides what may be disclosed. No field can carry a timetable,
    availability, subject, room or busy-block label.
    """

    id: uuid.UUID
    event_type: EventType
    created_at: datetime
    read: bool
    text: str
    link: LinkKind | None = None
    username: str | None = None
    group_id: uuid.UUID | None = None
    respond: bool = False


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    next_cursor: str | None


class UnreadCount(BaseModel):
    count: int


class ReadAll(BaseModel):
    """Mark as read everything up to and including this notification (D9).

    Anything that arrived after the client loaded `up_to` stays unread.
    """

    model_config = ConfigDict(extra="forbid")
    up_to: uuid.UUID


class Preferences(BaseModel):
    """Every event type and whether it is delivered. Default on (plan D4)."""

    friend_request_received: bool
    friend_request_accepted: bool
    group_member_removed: bool
    group_ownership_received: bool
    group_deleted: bool


class PreferencesUpdate(BaseModel):
    """Change any subset of the switches; others stay as they are."""

    model_config = ConfigDict(extra="forbid")
    friend_request_received: bool | None = None
    friend_request_accepted: bool | None = None
    group_member_removed: bool | None = None
    group_ownership_received: bool | None = None
    group_deleted: bool | None = None
