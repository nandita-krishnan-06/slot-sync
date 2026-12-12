"""People lookup, friend requests, friendships and blocking for the signed-in user.

Every function takes the caller's id from the verified token and the other
person's username from the request. Races are settled by the database: the
friendships primary key allows one row per pair, and every state change is a
conditional UPDATE or DELETE that matches only the expected state.

Blocking (decision D6): someone who has blocked the caller is invisible to
them, with the same 404 as a username that does not exist.
"""

import uuid

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.notifications import service as notifications
from app.notifications.models import (
    FRIEND_REQUEST_ACCEPTED,
    FRIEND_REQUEST_RECEIVED,
)
from app.profiles.models import Profile
from app.profiles.schemas import USERNAME_RE
from app.relationships.models import (
    ACCEPTED,
    PENDING,
    Block,
    Friendship,
    ordered_pair,
)
from app.relationships.schemas import (
    BlockedOut,
    FriendDetails,
    FriendOut,
    FriendRequestOut,
    FriendRequestsOut,
    PersonCard,
    PersonSummary,
    Relationship,
)
from app.universities.models import University

# Most outgoing requests one person may have waiting at once (decision D4).
MAX_PENDING_OUTGOING = 50


def error(status_code: int, code: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code})


def person_not_found() -> HTTPException:
    # One response for every reason a person cannot be found, so the answer
    # never reveals more than "no such person for you".
    return error(404, "person_not_found")


def _normalize(username: str) -> str | None:
    normalized = username.strip().lower()
    return normalized if USERNAME_RE.fullmatch(normalized) else None


def find_person(db: Session, me: uuid.UUID, username: str) -> Profile:
    """The profile with this username as the caller may see it, or 404.

    Input is matched case-insensitively. A person who has blocked the caller
    gets exactly the same 404 as a username that does not exist.
    """
    normalized = _normalize(username)
    if normalized is None:
        raise person_not_found()
    profile = db.scalar(select(Profile).where(Profile.username == normalized))
    if profile is None or _has_blocked(db, profile.user_id, me):
        raise person_not_found()
    return profile


def _has_blocked(db: Session, blocker: uuid.UUID, blocked: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(Block.blocker_id).where(
                Block.blocker_id == blocker, Block.blocked_id == blocked
            )
        )
        is not None
    )


def _lock_pair(db: Session, a: uuid.UUID, b: uuid.UUID) -> None:
    """Serialise changes to one pair's friendship and blocks until commit.

    Sending a request and blocking touch different tables, so no row lock
    covers both. Without this, a request inserted while a block is being
    committed could survive the block. The transaction-scoped advisory lock
    is released automatically at commit or rollback.
    """
    low, high = ordered_pair(a, b)
    db.execute(
        select(
            func.pg_advisory_xact_lock(
                func.hashtextextended(f"slotsync.pair:{low}:{high}", 0)
            )
        )
    )


def _pair_filter(a: uuid.UUID, b: uuid.UUID):
    low, high = ordered_pair(a, b)
    return and_(Friendship.user_low_id == low, Friendship.user_high_id == high)


def _relationship(row: Friendship | None, me: uuid.UUID) -> Relationship:
    if row is None:
        return "none"
    if row.status == ACCEPTED:
        return "friends"
    return "outgoing_request" if row.requester_id == me else "incoming_request"


def _get_pair(db: Session, me: uuid.UUID, other: uuid.UUID) -> Friendship | None:
    return db.scalar(select(Friendship).where(_pair_filter(me, other)))


def card(db: Session, me: uuid.UUID, person: Profile) -> PersonCard:
    if person.user_id == me:
        relationship: Relationship = "self"
    elif _has_blocked(db, me, person.user_id):
        relationship = "blocked"
    else:
        relationship = _relationship(_get_pair(db, me, person.user_id), me)
    # Profile details go to the person themselves and to friends with no
    # block (decision 062). Sharing a group grants schedule access through
    # the privacy policy, but not these details. Imported here to avoid a
    # circular import.
    from app.privacy.service import load_facts

    facts = load_facts(db, owner=person.user_id, viewer=me)
    allowed = facts.is_self or (facts.friends and not facts.blocked)
    details = _details(db, person) if allowed else None
    from app.photos.service import photo_url

    return PersonCard(
        username=person.username,
        display_name=person.display_name,
        relationship=relationship,
        details=details,
        photo_url=photo_url(db, person.user_id, facts),
    )


def _details(db: Session, person: Profile) -> FriendDetails:
    if person.university_id is not None:
        university = db.get(University, person.university_id)
        assert university is not None  # FK with ON DELETE RESTRICT
        university_name = university.name
    else:
        assert person.custom_university is not None  # CHECK one_university
        university_name = person.custom_university
    return FriendDetails(
        university=university_name,
        degree=person.degree,
        department=person.department,
        graduation_year=person.graduation_year,
    )


def get_person(db: Session, me: uuid.UUID, username: str) -> PersonCard:
    return card(db, me, find_person(db, me, username))


def send_request(db: Session, me: uuid.UUID, username: str) -> PersonCard:
    target = find_person(db, me, username)
    if target.user_id == me:
        raise error(422, "self_request")

    _lock_pair(db, me, target.user_id)
    # Checked again under the pair lock, so a block committed a moment ago
    # is always seen.
    if _has_blocked(db, target.user_id, me):
        raise person_not_found()
    if _has_blocked(db, me, target.user_id):
        raise error(409, "you_blocked")

    # Lock the caller's profile row so their concurrent sends are counted one
    # at a time and cannot overshoot the pending limit together. FOR NO KEY
    # UPDATE, not FOR UPDATE: the friendships foreign keys take KEY SHARE locks
    # on both profiles, and FOR UPDATE would block those, so two people
    # requesting each other at once would deadlock.
    db.execute(
        select(Profile.user_id)
        .where(Profile.user_id == me)
        .with_for_update(key_share=True)
    )

    existing = _get_pair(db, me, target.user_id)
    if existing is not None:
        raise _conflict_for(existing, me)

    pending = db.scalar(
        select(func.count())
        .select_from(Friendship)
        .where(Friendship.requester_id == me, Friendship.status == PENDING)
    )
    if pending is not None and pending >= MAX_PENDING_OUTGOING:
        raise error(409, "pending_limit_reached")

    low, high = ordered_pair(me, target.user_id)
    inserted = db.scalar(
        insert(Friendship)
        .values(user_low_id=low, user_high_id=high, requester_id=me, status=PENDING)
        .on_conflict_do_nothing()
        .returning(Friendship.user_low_id)
    )
    if inserted is None:
        # The other person sent theirs in the same instant and won the insert.
        db.rollback()
        row = _get_pair(db, me, target.user_id)
        raise _conflict_for(row, me) if row else error(409, "request_conflict")
    notifications.notify(
        db, recipient=target.user_id, event_type=FRIEND_REQUEST_RECEIVED, actor=me
    )
    db.commit()
    return card(db, me, target)


def _conflict_for(row: Friendship, me: uuid.UUID) -> HTTPException:
    relationship = _relationship(row, me)
    if relationship == "friends":
        return error(409, "already_friends")
    if relationship == "outgoing_request":
        return error(409, "request_exists")
    # They asked first: the caller should accept theirs (decision D2).
    return error(409, "incoming_request_exists")


def accept_request(db: Session, me: uuid.UUID, username: str) -> PersonCard:
    other = find_person(db, me, username)
    accepted = db.scalar(
        update(Friendship)
        .where(
            _pair_filter(me, other.user_id),
            Friendship.status == PENDING,
            Friendship.requester_id == other.user_id,
        )
        .values(status=ACCEPTED, accepted_at=func.now())
        .returning(Friendship.user_low_id)
    )
    if accepted is not None:
        notifications.settle_request(
            db, recipient=me, actor=other.user_id, withdrawn=False
        )
        notifications.notify(
            db,
            recipient=other.user_id,
            event_type=FRIEND_REQUEST_ACCEPTED,
            actor=me,
        )
    db.commit()
    if accepted is None:
        current = card(db, me, other)
        if current.relationship == "friends":
            return current  # a retried accept; nothing to change
        raise error(404, "request_not_found")
    return card(db, me, other)


def decline_request(db: Session, me: uuid.UUID, username: str) -> None:
    other = find_person(db, me, username)
    _delete_pending(db, me, other.user_id, requester=other.user_id)
    # The request is answered: its notification no longer needs attention.
    notifications.settle_request(db, recipient=me, actor=other.user_id, withdrawn=False)
    db.commit()


def cancel_request(db: Session, me: uuid.UUID, username: str) -> None:
    other = find_person(db, me, username)
    _delete_pending(db, me, other.user_id, requester=me)
    # Withdrawn: the other person no longer has anything to answer.
    notifications.settle_request(db, recipient=other.user_id, actor=me, withdrawn=True)
    db.commit()


def _delete_pending(
    db: Session, me: uuid.UUID, other: uuid.UUID, requester: uuid.UUID
) -> None:
    deleted = db.scalar(
        delete(Friendship)
        .where(
            _pair_filter(me, other),
            Friendship.status == PENDING,
            Friendship.requester_id == requester,
        )
        .returning(Friendship.user_low_id)
    )
    if deleted is None:
        db.rollback()
        raise error(404, "request_not_found")
    # The caller tidies the request's notification and commits, so the
    # request and its notification change together.


def _other_end(me: uuid.UUID):
    """The other person in each pair that involves the caller."""
    return func.coalesce(
        func.nullif(Friendship.user_low_id, me), Friendship.user_high_id
    )


def _involves(me: uuid.UUID):
    return or_(Friendship.user_low_id == me, Friendship.user_high_id == me)


def list_friends(db: Session, me: uuid.UUID) -> list[FriendOut]:
    rows = db.execute(
        select(Friendship.accepted_at, Profile)
        .join(Profile, Profile.user_id == _other_end(me))
        .where(Friendship.status == ACCEPTED, _involves(me))
        .order_by(func.lower(Profile.display_name), Profile.username)
    ).all()
    return [
        FriendOut(
            username=profile.username,
            display_name=profile.display_name,
            friends_since=accepted_at,
        )
        for accepted_at, profile in rows
    ]


def remove_friend(db: Session, me: uuid.UUID, username: str) -> None:
    """End a friendship. Either friend may do this without the other's approval."""
    other = find_person(db, me, username)
    deleted = db.scalar(
        delete(Friendship)
        .where(_pair_filter(me, other.user_id), Friendship.status == ACCEPTED)
        .returning(Friendship.user_low_id)
    )
    db.commit()
    if deleted is None:
        raise error(404, "friendship_not_found")


def list_requests(db: Session, me: uuid.UUID) -> FriendRequestsOut:
    rows = db.execute(
        select(Friendship.requester_id, Friendship.created_at, Profile)
        .join(Profile, Profile.user_id == _other_end(me))
        .where(Friendship.status == PENDING, _involves(me))
        .order_by(Friendship.created_at.desc(), Profile.username)
    ).all()
    incoming: list[FriendRequestOut] = []
    outgoing: list[FriendRequestOut] = []
    for requester_id, created_at, profile in rows:
        item = FriendRequestOut(
            person=PersonSummary(
                username=profile.username, display_name=profile.display_name
            ),
            created_at=created_at,
        )
        (outgoing if requester_id == me else incoming).append(item)
    return FriendRequestsOut(incoming=incoming, outgoing=outgoing)


def block(db: Session, me: uuid.UUID, username: str) -> None:
    """Block someone. Removes any friendship or request between the two.

    Repeating it is harmless. The blocked person is not told: to them the
    caller simply no longer exists.
    """
    target = find_person(db, me, username)
    if target.user_id == me:
        raise error(422, "self_block")
    _lock_pair(db, me, target.user_id)
    db.execute(
        insert(Block)
        .values(blocker_id=me, blocked_id=target.user_id)
        .on_conflict_do_nothing()
    )
    db.execute(delete(Friendship).where(_pair_filter(me, target.user_id)))
    notifications.forget_pair(db, me, target.user_id)
    db.commit()


def unblock(db: Session, me: uuid.UUID, username: str) -> None:
    """Remove the caller's own block. Restores nothing (decision D6).

    Looked up through the caller's own block rows, so it also works when the
    other person has blocked the caller too. Every failure is the same 404,
    so this cannot be used to test whether a hidden username exists.
    """
    normalized = _normalize(username)
    blocked_id = (
        db.scalar(
            select(Block.blocked_id)
            .join(Profile, Profile.user_id == Block.blocked_id)
            .where(Block.blocker_id == me, Profile.username == normalized)
        )
        if normalized
        else None
    )
    if blocked_id is None:
        raise error(404, "block_not_found")
    _lock_pair(db, me, blocked_id)
    db.execute(
        delete(Block).where(Block.blocker_id == me, Block.blocked_id == blocked_id)
    )
    db.commit()


def list_blocks(db: Session, me: uuid.UUID) -> list[BlockedOut]:
    rows = db.execute(
        select(Block.created_at, Profile)
        .join(Profile, Profile.user_id == Block.blocked_id)
        .where(Block.blocker_id == me)
        .order_by(Block.created_at.desc(), Profile.username)
    ).all()
    return [
        BlockedOut(
            username=profile.username,
            display_name=profile.display_name,
            blocked_at=created_at,
        )
        for created_at, profile in rows
    ]
