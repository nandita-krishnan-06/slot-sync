"""Privacy settings and the facts behind every visibility decision.

load_facts gathers what app.privacy.policy needs for one owner and viewer.
Every read of another person's schedule-derived data must go through
`decide`, or `decide_many` when one request asks about many people (search),
so the rule lives in one place.
"""

import uuid
from collections import defaultdict
from collections.abc import Collection

from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, aliased

from app.groups import service as groups
from app.groups.models import Group, GroupMember
from app.privacy.models import GroupVisibility, PrivacySettings, VisibilityOverride
from app.privacy.policy import (
    DEFAULT_VISIBILITY,
    Decision,
    Facts,
    Visibility,
    effective_visibility,
)
from app.privacy.schemas import GroupPrivacy, PersonPrivacy, PrivacyOut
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


def _shared_group_settings(owner: uuid.UUID, viewer: uuid.UUID | None = None):
    """Rows (viewer_id, owner's setting or None), one per group the owner shares.

    The owner's own membership rows joined to everyone else's in the same
    groups, with the owner's per-group setting where one exists.
    """
    mine = aliased(GroupMember)
    theirs = aliased(GroupMember)
    query = (
        select(theirs.user_id, GroupVisibility.visibility)
        .select_from(mine)
        .join(
            theirs,
            and_(theirs.group_id == mine.group_id, theirs.user_id != mine.user_id),
        )
        .outerjoin(
            GroupVisibility,
            and_(
                GroupVisibility.user_id == mine.user_id,
                GroupVisibility.group_id == mine.group_id,
            ),
        )
        .where(mine.user_id == owner)
    )
    return query if viewer is None else query.where(theirs.user_id == viewer)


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
    shared = db.execute(_shared_group_settings(owner, viewer)).all()
    return Facts(
        is_self=False,
        blocked=bool(blocked),
        friends=friends == ACCEPTED,
        default=default_visibility(db, owner),
        override=Visibility(override) if override else None,
        shared_groups=tuple(Visibility(v) if v else None for _, v in shared),
    )


def decide(db: Session, owner: uuid.UUID, viewer: uuid.UUID) -> Decision:
    """What `viewer` may see of `owner`'s schedule-derived information."""
    return effective_visibility(load_facts(db, owner, viewer))


def load_facts_many(
    db: Session, owners: Collection[uuid.UUID], viewer: uuid.UUID
) -> dict[uuid.UUID, Facts]:
    """`load_facts` for many owners and one viewer in five queries.

    A group search asks about up to 50 people at once. Calling `load_facts`
    for each would cost about five round trips per person (the N+1 query
    problem), so this reads each kind of fact for everyone at once and
    builds the same `Facts` per owner. The rule itself stays in
    `effective_visibility`.
    """
    wanted = set(owners)
    others = list(wanted - {viewer})
    facts: dict[uuid.UUID, Facts] = {}
    if viewer in wanted:
        facts[viewer] = Facts(is_self=True, blocked=False, friends=False)
    if not others:
        return facts

    blocked: set[uuid.UUID] = set()
    for blocker, blocked_id in db.execute(
        select(Block.blocker_id, Block.blocked_id).where(
            or_(
                and_(Block.blocker_id == viewer, Block.blocked_id.in_(others)),
                and_(Block.blocked_id == viewer, Block.blocker_id.in_(others)),
            )
        )
    ):
        blocked.add(blocked_id if blocker == viewer else blocker)

    friends: set[uuid.UUID] = set()
    for low, high in db.execute(
        select(Friendship.user_low_id, Friendship.user_high_id).where(
            Friendship.status == ACCEPTED,
            or_(
                and_(
                    Friendship.user_low_id == viewer,
                    Friendship.user_high_id.in_(others),
                ),
                and_(
                    Friendship.user_high_id == viewer,
                    Friendship.user_low_id.in_(others),
                ),
            ),
        )
    ):
        friends.add(high if low == viewer else low)

    overrides = {
        owner: Visibility(level)
        for owner, level in db.execute(
            select(VisibilityOverride.owner_id, VisibilityOverride.visibility).where(
                VisibilityOverride.owner_id.in_(others),
                VisibilityOverride.viewer_id == viewer,
            )
        )
    }

    defaults = {
        owner: Visibility(level)
        for owner, level in db.execute(
            select(PrivacySettings.user_id, PrivacySettings.default_visibility).where(
                PrivacySettings.user_id.in_(others)
            )
        )
    }

    # The owners' membership rows joined to the viewer's in the same groups,
    # with each owner's setting for that group where one exists.
    mine = aliased(GroupMember)
    theirs = aliased(GroupMember)
    shared: dict[uuid.UUID, list[Visibility | None]] = defaultdict(list)
    for owner, level in db.execute(
        select(mine.user_id, GroupVisibility.visibility)
        .select_from(mine)
        .join(
            theirs,
            and_(theirs.group_id == mine.group_id, theirs.user_id == viewer),
        )
        .outerjoin(
            GroupVisibility,
            and_(
                GroupVisibility.user_id == mine.user_id,
                GroupVisibility.group_id == mine.group_id,
            ),
        )
        .where(mine.user_id.in_(others))
    ):
        shared[owner].append(Visibility(level) if level else None)

    for owner in others:
        facts[owner] = Facts(
            is_self=False,
            blocked=owner in blocked,
            friends=owner in friends,
            default=defaults.get(owner, DEFAULT_VISIBILITY),
            override=overrides.get(owner),
            shared_groups=tuple(shared.get(owner, ())),
        )
    return facts


def decide_many(
    db: Session, owners: Collection[uuid.UUID], viewer: uuid.UUID
) -> dict[uuid.UUID, Decision]:
    """`decide` for every owner at once: what `viewer` may see of each."""
    return {
        owner: effective_visibility(facts)
        for owner, facts in load_facts_many(db, owners, viewer).items()
    }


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
    shared: dict[uuid.UUID, list[Visibility | None]] = defaultdict(list)
    for viewer, level in db.execute(_shared_group_settings(me)):
        shared[viewer].append(Visibility(level) if level else None)
    people_ids = friend_ids | overrides.keys() | shared.keys()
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
                shared_groups=tuple(shared.get(viewer, ())),
            )
        )
        people.append(
            PersonPrivacy(
                username=profile.username,
                display_name=profile.display_name,
                friend=viewer in friend_ids,
                shared_groups=len(shared.get(viewer, ())),
                override=overrides.get(viewer),
                effective=decision.level,
                reason=decision.reason,
            )
        )
    my_groups = db.execute(
        select(Group.id, Group.name, GroupVisibility.visibility)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .outerjoin(
            GroupVisibility,
            and_(GroupVisibility.group_id == Group.id, GroupVisibility.user_id == me),
        )
        .where(GroupMember.user_id == me)
        .order_by(func.lower(Group.name), Group.created_at)
    ).all()
    from app.photos.service import photo_audience  # avoids an import cycle

    return PrivacyOut(
        default_visibility=default,
        photo_visibility=photo_audience(db, me),
        groups=[
            GroupPrivacy(
                id=group_id, name=name, visibility=Visibility(level) if level else None
            )
            for group_id, name, level in my_groups
        ],
        people=people,
    )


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
    """Set how much one person sees.

    Only for someone the caller currently shares a friendship or a group with
    (Task 025 decision D11, amending 065). Once set, it outlives that
    relationship but grants nothing on its own.
    """
    viewer = find_person(db, me, username)
    if viewer.user_id == me:
        raise error(422, "self_override")
    facts = load_facts(db, me, viewer.user_id)
    if not facts.friends and not facts.shared_groups:
        raise error(409, "no_relationship")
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


def set_group_visibility(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, level: Visibility
) -> PrivacyOut:
    """Choose what one of the caller's groups sees of them. Members only."""
    group = groups.get_membership(db, me, group_id)
    db.execute(
        insert(GroupVisibility)
        .values(user_id=me, group_id=group.id, visibility=level.value)
        .on_conflict_do_update(
            index_elements=[GroupVisibility.user_id, GroupVisibility.group_id],
            set_={"visibility": level.value, "updated_at": func.now()},
        )
    )
    db.commit()
    return get_privacy(db, me)


def clear_group_visibility(
    db: Session, me: uuid.UUID, group_id: uuid.UUID
) -> PrivacyOut:
    """Let the group inherit the caller's default again. Repeating is harmless."""
    group = groups.get_membership(db, me, group_id)
    db.execute(
        delete(GroupVisibility).where(
            GroupVisibility.user_id == me, GroupVisibility.group_id == group.id
        )
    )
    db.commit()
    return get_privacy(db, me)
