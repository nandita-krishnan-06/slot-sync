"""Group invitation links: create, list, revoke, preview and accept.

Acceptance is the part that must be exactly right under concurrency
(INV-01, AC-33). It locks the group row and then the invite row, always in
that order, the same order every other membership change uses, so two
requests for the last use are applied one after the other: the second sees
the updated count and is refused. Revocation takes the same locks, so an
acceptance ordered after a revocation always sees it. Expiry is compared
with the database's clock_timestamp() at that moment, not the API server's
clock and not now(), which is frozen at the start of the transaction.

Every reason a link cannot be used gives the same 404 invite_not_valid, so
a token reveals nothing about the group unless it would work.
"""

import uuid

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.groups import service as groups
from app.groups.models import Group, GroupMember
from app.invites.models import GROUP, Invite
from app.invites.presets import EXPIRY, TOKEN_RE, new_token
from app.invites.schemas import (
    InviteAccepted,
    InviteCreate,
    InviteOut,
    InvitePreview,
)
from app.profiles.models import Profile
from app.relationships.models import Block
from app.relationships.schemas import PersonSummary

# Most active links one group may have at once (decision D10).
MAX_ACTIVE_LINKS = 20


def invite_not_valid():
    return groups.error(404, "invite_not_valid")


def _active():
    """SQL condition: the link can still admit someone right now."""
    return and_(
        Invite.revoked_at.is_(None),
        or_(Invite.expires_at.is_(None), Invite.expires_at > func.clock_timestamp()),
        or_(Invite.max_uses.is_(None), Invite.uses < Invite.max_uses),
    )


def add_group_invite(
    db: Session,
    group_id: uuid.UUID,
    created_by: uuid.UUID,
    body: InviteCreate | None = None,
) -> Invite:
    """Adds a link to the session without committing (used at group creation)."""
    body = body or InviteCreate()
    invite = Invite(
        token=new_token(),
        kind=GROUP,
        group_id=group_id,
        created_by=created_by,
        expires_at=func.now() + EXPIRY[body.expires_in],
        max_uses=body.max_uses,
    )
    db.add(invite)
    return invite


def _out(invite: Invite) -> InviteOut:
    return InviteOut(
        id=invite.id,
        token=invite.token,
        expires_at=invite.expires_at,
        max_uses=invite.max_uses,
        uses=invite.uses,
        created_at=invite.created_at,
    )


def list_group_invites(
    db: Session, me: uuid.UUID, group_id: uuid.UUID
) -> list[InviteOut]:
    """Active links, newest first. Every member may see and share them (D2)."""
    group = groups.get_membership(db, me, group_id)
    invites = db.scalars(
        select(Invite)
        .where(Invite.group_id == group.id, _active())
        .order_by(Invite.created_at.desc(), Invite.id)
    ).all()
    return [_out(invite) for invite in invites]


def create_group_invite(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, body: InviteCreate
) -> InviteOut:
    group = groups.get_owned(db, me, group_id)  # locks the group row
    active = db.scalar(
        select(func.count())
        .select_from(Invite)
        .where(Invite.group_id == group.id, _active())
    )
    if active is not None and active >= MAX_ACTIVE_LINKS:
        raise groups.error(409, "invite_limit_reached")
    invite = add_group_invite(db, group.id, me, body)
    db.commit()
    db.refresh(invite)
    return _out(invite)


def revoke_group_invite(
    db: Session, me: uuid.UUID, group_id: uuid.UUID, invite_id: uuid.UUID
) -> None:
    """Revoke a link. Owner only. Repeating it is harmless."""
    group = groups.get_owned(db, me, group_id)  # group row first, then invite
    revoked = db.scalar(
        select(Invite.id)
        .where(Invite.id == invite_id, Invite.group_id == group.id)
        .with_for_update()
    )
    if revoked is None:
        raise groups.error(404, "invite_not_found")
    db.execute(
        update(Invite)
        .where(Invite.id == invite_id, Invite.revoked_at.is_(None))
        .values(revoked_at=func.clock_timestamp())
    )
    db.commit()


def _find(db: Session, token: str) -> Invite:
    if not TOKEN_RE.fullmatch(token):
        raise invite_not_valid()
    invite = db.scalar(select(Invite).where(Invite.token == token))
    if invite is None or invite.kind != GROUP:
        raise invite_not_valid()
    return invite


def _is_member(db: Session, group_id: uuid.UUID, user_id: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(GroupMember.user_id).where(
                GroupMember.group_id == group_id, GroupMember.user_id == user_id
            )
        )
        is not None
    )


def preview(db: Session, me: uuid.UUID, token: str) -> InvitePreview:
    invite = _find(db, token)
    assert invite.group_id is not None  # CHECK group_matches_kind
    member = _is_member(db, invite.group_id, me)
    still_active = db.scalar(select(Invite.id).where(Invite.id == invite.id, _active()))
    if still_active is None and not member:
        raise invite_not_valid()
    group = db.get(Group, invite.group_id)
    assert group is not None  # FK with ON DELETE CASCADE
    return InvitePreview(
        kind="group",
        group_name=group.name,
        invited_by=_inviter(db, invite.created_by, me),
        expires_at=invite.expires_at,
        already_member=member,
    )


def _inviter(db: Session, creator: uuid.UUID, me: uuid.UUID) -> PersonSummary | None:
    # Someone who has blocked the viewer stays invisible to them (decision 063).
    hidden = db.scalar(
        select(Block.blocker_id).where(
            Block.blocker_id == creator, Block.blocked_id == me
        )
    )
    profile = db.get(Profile, creator)
    if hidden is not None or profile is None:
        return None
    return PersonSummary(username=profile.username, display_name=profile.display_name)


def accept(db: Session, me: uuid.UUID, token: str) -> InviteAccepted:
    """Join the group behind a link. Retrying after success changes nothing."""
    invite = _find(db, token)
    invite_id, group_id = invite.id, invite.group_id
    assert group_id is not None
    db.rollback()  # end the read above; the decision is made under locks

    group = db.scalar(
        select(Group).where(Group.id == group_id).with_for_update(key_share=True)
    )
    if group is None:
        raise invite_not_valid()  # the group was deleted a moment ago
    db.scalar(select(Invite.id).where(Invite.id == invite_id).with_for_update())

    # Members first: a retry after joining with the last use must still
    # succeed, and an existing member spends nothing (decision D4).
    if _is_member(db, group_id, me):
        db.commit()
        return InviteAccepted(group_id=group_id, already_member=True)

    usable = db.scalar(select(Invite.id).where(Invite.id == invite_id, _active()))
    if usable is None:
        raise invite_not_valid()
    members = db.scalar(
        select(func.count())
        .select_from(GroupMember)
        .where(GroupMember.group_id == group_id)
    )
    if members is not None and members >= groups.MAX_MEMBERS:
        raise groups.error(409, "group_full")

    db.add(GroupMember(group_id=group_id, user_id=me))
    db.execute(
        update(Invite).where(Invite.id == invite_id).values(uses=Invite.uses + 1)
    )
    db.commit()
    return InviteAccepted(group_id=group_id, already_member=False)
