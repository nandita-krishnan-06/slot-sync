"""People lookup and friend requests for the signed-in user.

Every function takes the caller's id from the verified token and the other
person's username from the request. Races are settled by the database: the
friendships primary key allows one row per pair, and every state change is a
conditional UPDATE or DELETE that matches only the expected state.
"""

import uuid

from fastapi import HTTPException
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.profiles.models import Profile
from app.profiles.schemas import USERNAME_RE
from app.relationships.models import ACCEPTED, PENDING, Friendship, ordered_pair
from app.relationships.schemas import (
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


def find_person(db: Session, username: str) -> Profile:
    """The profile with this username, or 404. Input is matched case-insensitively."""
    normalized = username.strip().lower()
    if not USERNAME_RE.fullmatch(normalized):
        raise person_not_found()
    profile = db.scalar(select(Profile).where(Profile.username == normalized))
    if profile is None:
        raise person_not_found()
    return profile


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
    else:
        relationship = _relationship(_get_pair(db, me, person.user_id), me)
    details = _details(db, person) if relationship in ("self", "friends") else None
    return PersonCard(
        username=person.username,
        display_name=person.display_name,
        relationship=relationship,
        details=details,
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
    return card(db, me, find_person(db, username))


def send_request(db: Session, me: uuid.UUID, username: str) -> PersonCard:
    target = find_person(db, username)
    if target.user_id == me:
        raise error(422, "self_request")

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
    other = find_person(db, username)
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
    db.commit()
    if accepted is None:
        current = card(db, me, other)
        if current.relationship == "friends":
            return current  # a retried accept; nothing to change
        raise error(404, "request_not_found")
    return card(db, me, other)


def decline_request(db: Session, me: uuid.UUID, username: str) -> None:
    other = find_person(db, username)
    _delete_pending(db, me, other.user_id, requester=other.user_id)


def cancel_request(db: Session, me: uuid.UUID, username: str) -> None:
    other = find_person(db, username)
    _delete_pending(db, me, other.user_id, requester=me)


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
    db.commit()
    if deleted is None:
        raise error(404, "request_not_found")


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
    other = find_person(db, username)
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
