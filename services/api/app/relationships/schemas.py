"""Request and response shapes for people lookup and friend requests.

People are named by username, which is permanent (decision 056), so no
internal user id ever appears in these responses (Task 024 decision D9).
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Relationship = Literal[
    "self", "none", "outgoing_request", "incoming_request", "friends"
]


class PersonSummary(BaseModel):
    """The least a person reveals to anyone who knows their username (D5)."""

    username: str
    display_name: str


class PersonCard(PersonSummary):
    """A person as the caller sees them, with the caller's relationship to them."""

    relationship: Relationship


class FriendRequestCreate(BaseModel):
    """Body of POST /api/v1/friend-requests."""

    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=64)


class FriendRequestOut(BaseModel):
    person: PersonSummary
    created_at: datetime


class FriendRequestsOut(BaseModel):
    """The caller's pending requests, newest first."""

    incoming: list[FriendRequestOut]
    outgoing: list[FriendRequestOut]
