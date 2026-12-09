"""Privacy settings and the facts behind every visibility decision.

load_facts gathers what app.privacy.policy needs for one owner and viewer.
Every read of another person's schedule-derived data must go through
`decide`, so the rule lives in one place.
"""

import uuid

from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.privacy.models import PrivacySettings, VisibilityOverride
from app.privacy.policy import (
    DEFAULT_VISIBILITY,
    Decision,
    Facts,
    Visibility,
    effective_visibility,
)
from app.privacy.schemas import PersonPrivacy, PrivacyOut
from app.profiles.models import Profile
from app.profiles.schemas import USERNAME_RE
from app.relationships.models import ACCEPTED, Block, Friendship, ordered_pair
from app.relationships.service import error, find_person


def default_visibility(db: Session, owner: uuid.UUID) -> Visibility:
    stored = db.scalar(
        select(PrivacySettings.default_visibility).where(
            PrivacySettings.user_id == owner
        )
    )
    return Visibility(stored) if stored else DEFAULT_VISIBILITY


def load_facts(db: Session, owner: uuid.UUID, viewer: uuid.UUID) -> Facts:
    if owner == viewer:
        return Facts(is_self=True, blocked=False, friends=False)
    blocked = db.scalar(
        select(func.count())
        .select_from(Block)
        .where(
            or_(
                and_(Block.blocker_id == owner, Block.blocked_id == viewer),
                and_(Block.blocker_id == viewer, Block.blocked_id == owner),
            )
        )
    )
    low, high = ordered_pair(owner, viewer)
    friends = db.scalar(
        select(Friendship.status).where(
            Friendship.user_low_id == low, Friendship.user_high_id == high
        )
    )
    override = db.scalar(
        select(VisibilityOverride.visibility).where(
            VisibilityOverride.owner_id == owner,
            VisibilityOverride.viewer_id == viewer,
        )
    )
    return Facts(
        is_self=False,
        blocked=bool(blocked),
        friends=friends == ACCEPTED,
        default=default_visibility(db, owner),
        override=Visibility(override) if override else None,
    )


def decide(db: Session, owner: uuid.UUID, viewer: uuid.UUID) -> Decision:
    """What `viewer` may see of `owner`'s schedule-derived information."""
    return effective_visibility(load_facts(db, owner, viewer))


def get_privacy(db: Session, me: uuid.UUID) -> PrivacyOut:
    default = default_visibility(db, me)
    other = func.coalesce(
        func.nullif(Friendship.user_low_id, me), Friendship.user_high_id
    )
    friend_ids = set(
        db.scalars(
            select(other).where(
                Friendship.status == ACCEPTED,
                or_(Friendship.user_low_id == me, Friendship.user_high_id == me),
            )
        )
    )
    overrides = {
        viewer: Visibility(level)
        for viewer, level in db.execute(
            select(VisibilityOverride.viewer_id, VisibilityOverride.visibility).where(
                VisibilityOverride.owner_id == me
            )
        )
    }
    people_ids = friend_ids | overrides.keys()
    blocked_ids = set(
        db.scalars(select(Block.blocked_id).where(Block.blocker_id == me))
    ) | set(db.scalars(select(Block.blocker_id).where(Block.blocked_id == me)))
    profiles = db.scalars(
        select(Profile)
        .where(Profile.user_id.in_(people_ids))
        .order_by(func.lower(Profile.display_name), Profile.username)
    ).all()

    people = []
    for profile in profiles:
        viewer = profile.user_id
        decision = effective_visibility(
            Facts(
                is_self=False,
                blocked=viewer in blocked_ids,
                friends=viewer in friend_ids,
                default=default,
                override=overrides.get(viewer),
            )
        )
        people.append(
            PersonPrivacy(
                username=profile.username,
                display_name=profile.display_name,
                friend=viewer in friend_ids,
                override=overrides.get(viewer),
                effective=decision.level,
                reason=decision.reason,
            )
        )
    return PrivacyOut(default_visibility=default, people=people)


def set_default(db: Session, me: uuid.UUID, level: Visibility) -> PrivacyOut:
    db.execute(
        insert(PrivacySettings)
        .values(user_id=me, default_visibility=level.value)
        .on_conflict_do_update(
            index_elements=[PrivacySettings.user_id],
            set_={"default_visibility": level.value, "updated_at": func.now()},
        )
    )
    db.commit()
    return get_privacy(db, me)


def set_override(
    db: Session, me: uuid.UUID, username: str, level: Visibility
) -> PrivacyOut:
    """Set how much one friend sees. Only current friends (decision D7)."""
    viewer = find_person(db, me, username)
    if viewer.user_id == me:
        raise error(422, "self_override")
    if not load_facts(db, me, viewer.user_id).friends:
        raise error(409, "not_friends")
    db.execute(
        insert(VisibilityOverride)
        .values(owner_id=me, viewer_id=viewer.user_id, visibility=level.value)
        .on_conflict_do_update(
            index_elements=[VisibilityOverride.owner_id, VisibilityOverride.viewer_id],
            set_={"visibility": level.value, "updated_at": func.now()},
        )
    )
    db.commit()
    return get_privacy(db, me)


def clear_override(db: Session, me: uuid.UUID, username: str) -> PrivacyOut:
    """Go back to the default for this person.

    Found through the caller's own overrides, so it works after a friendship
    ends or a block, and every failure is the same 404.
    """
    normalized = username.strip().lower()
    deleted = None
    if USERNAME_RE.fullmatch(normalized):
        viewer_id = select(Profile.user_id).where(Profile.username == normalized)
        deleted = db.scalar(
            delete(VisibilityOverride)
            .where(
                VisibilityOverride.owner_id == me,
                VisibilityOverride.viewer_id == viewer_id.scalar_subquery(),
            )
            .returning(VisibilityOverride.viewer_id)
        )
    db.commit()
    if deleted is None:
        raise error(404, "override_not_found")
    return get_privacy(db, me)
