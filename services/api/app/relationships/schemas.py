"""Request and response shapes for people lookup and friend requests.

People are named by username, which is permanent (decision 056), so no
internal user id ever appears in these responses (Task 024 decision D9).
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

# "blocked" means the caller has blocked this person. Someone who has blocked
# the caller is never returned at all.
Relationship = Literal[
    "self", "none", "outgoing_request", "incoming_request", "friends", "blocked"
]


class PersonSummary(BaseModel):
    """The least a person reveals to anyone who knows their username (D5)."""

    username: str
    display_name: str


class FriendDetails(BaseModel):
    """Profile details only friends (and the person themselves) see (D5)."""

    university: str
    degree: str | None
    department: str | None
    graduation_year: int | None


class PersonCard(PersonSummary):
    """A person as the caller sees them, with the caller's relationship to them.

    `details` is null unless the caller is this person or their friend.
    """

    relationship: Relationship
    details: FriendDetails | None = None
    # A signed URL for the person's photo, or null when they have none or
    # their photo setting does not include the caller (Task 033 D3, D4).
    photo_url: str | None = None


class FriendOut(PersonSummary):
    friends_since: datetime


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


class BlockedOut(PersonSummary):
    blocked_at: datetime
