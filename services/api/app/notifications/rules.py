"""Pure notification rules: who gets what, and how a stored row reads now.

Nothing here touches the database. The service (Task 032c) gathers the
current facts and calls these functions, so every disclosure decision is
testable on its own (plan D3, D6, D8).
"""

from collections.abc import Mapping
from dataclasses import dataclass

from app.notifications.models import (
    EVENT_TYPES,
    FRIEND_REQUEST_ACCEPTED,
    FRIEND_REQUEST_RECEIVED,
    GROUP_DELETED,
    GROUP_MEMBER_REMOVED,
    GROUP_OWNERSHIP_RECEIVED,
)

# A person keeps their newest 200 notifications (plan D8).
KEEP_NEWEST = 200

FORMER_USER = "A former SlotSync user"


def is_enabled(preferences: Mapping[str, bool], event_type: str) -> bool:
    """A type is on unless the person turned it off. Unknown types are off."""
    if event_type not in EVENT_TYPES:
        return False
    return preferences.get(event_type, True)


def should_deliver(
    *,
    event_type: str,
    recipient_id: object,
    actor_id: object | None,
    preferences: Mapping[str, bool],
    blocked: bool,
) -> bool:
    """Whether to write a notification at all (plan D3).

    Never to oneself, never between people with a block in either direction,
    and never through a disabled preference. Checked in the transaction that
    makes the change, so a disabled type can never deliver later.
    """
    if actor_id is not None and actor_id == recipient_id:
        return False
    if blocked:
        return False
    return is_enabled(preferences, event_type)


@dataclass(frozen=True)
class Facts:
    """The current state a stored notification is read against.

    `actor_name` and `actor_username` are None when the actor's account no
    longer exists. `group_name` is the group's name now, None when the
    recipient is not a member (or the group is gone).
    """

    event_type: str
    blocked: bool = False
    actor_name: str | None = None
    actor_username: str | None = None
    request_pending: bool = False
    is_member: bool = False
    group_name: str | None = None
    group_name_snapshot: str | None = None


@dataclass(frozen=True)
class View:
    """What the recipient may see. `link` is a page kind, never a URL."""

    text: str
    link: str | None = None  # "person", "requests" or "group"
    username: str | None = None
    group_id_needed: bool = False
    respond: bool = False  # offer Accept and Decline


def render(facts: Facts) -> View | None:
    """Render one notification against current facts, or None to hide it.

    A blocked pair never sees each other's notifications (D6, PRIV-04).
    Nothing returned holds timetable, availability or private data, and no
    denial reveals why something changed.
    """
    kind = facts.event_type
    if kind in (FRIEND_REQUEST_RECEIVED, FRIEND_REQUEST_ACCEPTED):
        if facts.blocked:
            return None
        if facts.actor_name is None:
            return View(
                text=f"{FORMER_USER} "
                + (
                    "sent you a friend request."
                    if kind == FRIEND_REQUEST_RECEIVED
                    else "accepted your friend request."
                )
            )
        if kind == FRIEND_REQUEST_ACCEPTED:
            return View(
                text=f"{facts.actor_name} accepted your friend request.",
                link="person",
                username=facts.actor_username,
            )
        if facts.request_pending:
            return View(
                text=f"{facts.actor_name} sent you a friend request.",
                link="requests",
                username=facts.actor_username,
                respond=True,
            )
        return View(
            text=f"{facts.actor_name} sent you a friend request. No longer pending.",
            link="person",
            username=facts.actor_username,
        )
    if kind == GROUP_MEMBER_REMOVED:
        name = facts.group_name_snapshot
        return View(text=f"You were removed from {name}." if name else _GONE)
    if kind == GROUP_DELETED:
        name = facts.group_name_snapshot
        return View(text=f"{name} was deleted." if name else _GONE)
    if kind == GROUP_OWNERSHIP_RECEIVED:
        if facts.is_member and facts.group_name:
            return View(
                text=f"You are now the owner of {facts.group_name}.",
                link="group",
                group_id_needed=True,
            )
        return View(text="You were made owner of a group you are no longer in.")
    return None


_GONE = "A group you were in changed."
