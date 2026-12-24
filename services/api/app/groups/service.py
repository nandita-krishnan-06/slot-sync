"""Private groups: create, list, read the roster, rename, delete and leave.

Every function takes the caller's id from the verified token. Anyone who is
not a member gets the same 404 as a group that does not exist, so the API
never confirms that a private group exists (REL-02, AC-03). Members asking
for an owner-only action get 403 owner_only (REL-03).

Changes to a group's membership or ownership first lock the group row, so
leave, rename, delete and (later) join, transfer and removal are applied one
at a time per group. FOR NO KEY UPDATE, not FOR UPDATE: inserting a member
takes a KEY SHARE lock on the group row through the foreign key, and FOR
UPDATE would conflict with it (the milestone 7 deadlock lesson).
"""

import uuid

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.groups.models import Group, GroupMember
from app.groups.schemas import (
    GroupDetail,
    GroupFace,
    GroupMemberOut,
    GroupSummary,
    Role,
)
from app.notifications import service as notifications
from app.notifications.models import (
    GROUP_DELETED,
    GROUP_MEMBER_REMOVED,
    GROUP_OWNERSHIP_RECEIVED,
)
from app.profiles.models import Profile
from app.profiles.schemas import USERNAME_RE

# Limits (Task 025 decision D10). Constants, easy to raise later.
MAX_MEMBERS = 50
MAX_OWNED_GROUPS = 20
# Faces on a group's card (Task 037e): the rest show as "+N".
PREVIEW_SIZE = 4


def error(status_code: int, code: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code})


def group_not_found() -> HTTPException:
    # One answer for "no such group" and "not your group".
    return error(404, "group_not_found")


def _role(group: Group, user_id: uuid.UUID) -> Role:
    return "owner" if group.owner_id == user_id else "member"


def get_membership(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, *, lock: bool = False
) -> Group:
    """The group if the caller is a member, else 404. Optionally locks it."""
    query = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id == group_id, GroupMember.user_id == me)
    )
    if lock:
        query = query.with_for_update(key_share=True, of=Group)
    group = db.scalar(query)
    if group is None:
        raise group_not_found()
    return group


def get_owned(db: Session, me: uuid.UUID, group_id: uuid.UUID) -> Group:
    group = get_membership(db, me, group_id, lock=True)
    if group.owner_id != me:
        raise error(403, "owner_only")
    return group


def create_group(db: Session, me: uuid.UUID, name: str) -> GroupDetail:
    """Create a group owned by the caller, who becomes its first member."""
    # Serialise the caller's own creations so two at once cannot both pass
    # the limit check (same pattern as the pending-request limit).
    db.execute(
        select(Profile.user_id)
        .where(Profile.user_id == me)
        .with_for_update(key_share=True)
    )
    owned = db.scalar(
        select(func.count()).select_from(Group).where(Group.owner_id == me)
    )
    if owned is not None and owned >= MAX_OWNED_GROUPS:
        raise error(409, "group_limit_reached")
    group = Group(name=name, owner_id=me)
    db.add(group)
    db.flush()  # assigns the id; the owner-is-member check waits for commit
    db.add(GroupMember(group_id=group.id, user_id=me))
    # Creating a group also creates its first link (REL-02), with the
    # default presets. Imported here: invites builds on this module.
    from app.invites.service import add_group_invite

    add_group_invite(db, group.id, me)
    db.commit()
    return get_group(db, me, group.id)


def list_groups(db: Session, me: uuid.UUID) -> list[GroupSummary]:
    counts = (
        select(GroupMember.group_id, func.count().label("member_count"))
        .group_by(GroupMember.group_id)
        .subquery()
    )
    rows = db.execute(
        select(Group, GroupMember.joined_at, counts.c.member_count)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .join(counts, counts.c.group_id == Group.id)
        .where(GroupMember.user_id == me)
        .order_by(func.lower(Group.name), Group.created_at)
    ).all()
    previews = _previews(db, me, [group.id for group, _, _ in rows])
    return [
        GroupSummary(
            id=group.id,
            name=group.name,
            my_role=_role(group, me),
            member_count=member_count,
            joined_at=joined_at,
            preview=previews.get(group.id, []),
        )
        for group, joined_at, member_count in rows
    ]


def _previews(
    db: Session, me: uuid.UUID, group_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[GroupFace]]:
    """Up to PREVIEW_SIZE other members per group, in one query."""
    if not group_ids:
        return {}
    ranked = (
        select(
            GroupMember.group_id,
            GroupMember.user_id,
            GroupMember.joined_at,
            func.row_number()
            .over(
                partition_by=GroupMember.group_id,
                order_by=(GroupMember.joined_at, GroupMember.user_id),
            )
            .label("place"),
        )
        .where(GroupMember.group_id.in_(group_ids), GroupMember.user_id != me)
        .subquery()
    )
    rows = db.execute(
        select(ranked.c.group_id, Profile.username, Profile.display_name)
        .join(Profile, Profile.user_id == ranked.c.user_id)
        .where(ranked.c.place <= PREVIEW_SIZE)
        .order_by(ranked.c.group_id, ranked.c.place)
    ).all()
    previews: dict[uuid.UUID, list[GroupFace]] = {}
    for group_id, username, display_name in rows:
        previews.setdefault(group_id, []).append(
            GroupFace(username=username, display_name=display_name)
        )
    return previews


def get_group(db: Session, me: uuid.UUID, group_id: uuid.UUID) -> GroupDetail:
    """The group and its roster, for members only.

    Blocks do not hide anyone here (Task 025 decision D7): hiding a person
    from a shared roster would reveal the block. Blocks deny schedule access
    instead, through the privacy policy.
    """
    group = get_membership(db, me, group_id)
    rows = db.execute(
        select(GroupMember.joined_at, Profile)
        .join(Profile, Profile.user_id == GroupMember.user_id)
        .where(GroupMember.group_id == group.id)
        .order_by(func.lower(Profile.display_name), Profile.username)
    ).all()
    members = [
        GroupMemberOut(
            username=profile.username,
            display_name=profile.display_name,
            role=_role(group, profile.user_id),
            joined_at=joined_at,
        )
        for joined_at, profile in rows
    ]
    # The owner first, then everyone else by name.
    members.sort(key=lambda member: member.role != "owner")
    return GroupDetail(
        id=group.id,
        name=group.name,
        my_role=_role(group, me),
        created_at=group.created_at,
        members=members,
    )


def rename_group(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, name: str
) -> GroupDetail:
    group = get_owned(db, me, group_id)
    db.execute(
        update(Group)
        .where(Group.id == group.id)
        .values(name=name, updated_at=func.now())
    )
    db.commit()
    return get_group(db, me, group_id)


def delete_group(db: Session, me: uuid.UUID, group_id: uuid.UUID) -> None:
    """Delete the group and every membership (REL-03). Owner only."""
    group = get_owned(db, me, group_id)
    # Everyone else hears about it (plan D2). The name is copied because the
    # group is about to disappear; they all knew it.
    others = db.scalars(
        select(GroupMember.user_id).where(
            GroupMember.group_id == group.id, GroupMember.user_id != me
        )
    ).all()
    for member in others:
        notifications.notify(
            db, recipient=member, event_type=GROUP_DELETED, group_name=group.name
        )
    db.execute(delete(Group).where(Group.id == group.id))
    db.commit()


def leave_group(db: Session, me: uuid.UUID, group_id: uuid.UUID) -> None:
    """Leave a group. The owner must transfer ownership or delete it first."""
    group = get_membership(db, me, group_id, lock=True)
    if group.owner_id == me:
        raise error(409, "owner_must_transfer")
    db.execute(
        delete(GroupMember).where(
            GroupMember.group_id == group.id, GroupMember.user_id == me
        )
    )
    db.commit()


def _member_by_username(db: Session, group_id: uuid.UUID, username: str) -> uuid.UUID:
    """A current member's id, found within the group only, or 404.

    Blocks do not hide members from the owner here (Task 025 decision D8):
    the owner must be able to remove anyone, and may hand the group to any
    member.
    """
    normalized = username.strip().lower()
    member = None
    if USERNAME_RE.fullmatch(normalized):
        member = db.scalar(
            select(GroupMember.user_id)
            .join(Profile, Profile.user_id == GroupMember.user_id)
            .where(GroupMember.group_id == group_id, Profile.username == normalized)
        )
    if member is None:
        raise error(404, "member_not_found")
    return member


def transfer_ownership(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, username: str
) -> GroupDetail:
    """Make another member the owner. The caller becomes an ordinary member.

    Ownership adds administrative power only, never schedule access
    (decision 041), so any current member is eligible.
    """
    group = get_owned(db, me, group_id)  # locks the group row
    heir = _member_by_username(db, group.id, username)
    if heir == me:
        raise error(422, "self_transfer")
    db.execute(
        update(Group)
        .where(Group.id == group.id)
        .values(owner_id=heir, updated_at=func.now())
    )
    notifications.notify(
        db, recipient=heir, event_type=GROUP_OWNERSHIP_RECEIVED, group_id=group.id
    )
    db.commit()
    return get_group(db, me, group_id)


def remove_member(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, username: str
) -> None:
    """Remove someone from the group (REL-03). Owner only.

    Their group-derived access ends at once (REL-04); friendships and their
    own data are untouched. They get a notification that names the group
    but not who removed them (Task 032 plan D2, D6).
    """
    group = get_owned(db, me, group_id)
    member = _member_by_username(db, group.id, username)
    if member == me:
        raise error(422, "self_remove")
    db.execute(
        delete(GroupMember).where(
            GroupMember.group_id == group.id, GroupMember.user_id == member
        )
    )
    notifications.notify(
        db,
        recipient=member,
        event_type=GROUP_MEMBER_REMOVED,
        group_id=group.id,
        group_name=group.name,
    )
    db.commit()
