import uuid

from fastapi import APIRouter, Depends, status

from app.db.session import DbSession
from app.invites import service
from app.invites.schemas import (
    InviteAccepted,
    InviteCreate,
    InviteOut,
    InvitePreview,
    InviteToken,
    PersonalInviteCreate,
)
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

router = APIRouter(prefix="/api/v1", tags=["invites"], dependencies=[Depends(no_store)])

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
OWNER_ONLY = {403: {"description": "profile_required or owner_only"}}
GROUP_NOT_FOUND = {404: {"description": "group_not_found (also when not a member)"}}
NOT_VALID = {
    404: {"description": "invite_not_valid: unknown, revoked, expired or used up"}
}


@router.get(
    "/groups/{group_id}/invites",
    response_model=list[InviteOut],
    responses=COMMON | GROUP_NOT_FOUND,
)
def list_group_invites(
    group_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> list[InviteOut]:
    """The group's active links, newest first. Any member may share them."""
    return service.list_group_invites(db, me.user_id, group_id)


@router.post(
    "/groups/{group_id}/invites",
    response_model=InviteOut,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | OWNER_ONLY
    | GROUP_NOT_FOUND
    | {
        409: {"description": "invite_limit_reached"},
        422: {"description": "bad preset"},
    },
)
def create_group_invite(
    group_id: uuid.UUID, body: InviteCreate, me: RequireProfile, db: DbSession
) -> InviteOut:
    """Create a link with an expiry and an optional use limit. Owner only."""
    return service.create_group_invite(db, me.user_id, group_id, body)


@router.delete(
    "/groups/{group_id}/invites/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON
    | OWNER_ONLY
    | {404: {"description": "group_not_found or invite_not_found"}},
)
def revoke_group_invite(
    group_id: uuid.UUID, invite_id: uuid.UUID, me: RequireProfile, db: DbSession
):
    """Revoke a link so it admits nobody else. Owner only; repeating is harmless."""
    service.revoke_group_invite(db, me.user_id, group_id, invite_id)


@router.post(
    "/invites/preview",
    response_model=InvitePreview,
    responses=COMMON | NOT_VALID | {422: {"description": "invalid body"}},
)
def preview_invite(body: InviteToken, me: RequireProfile, db: DbSession):
    """What a link leads to. A group link shows the group name, who shared it
    and its expiry, never the roster. A personal link shows its owner's card.
    """
    return service.preview(db, me.user_id, body.token)


@router.post(
    "/invites/accept",
    response_model=InviteAccepted,
    responses=COMMON
    | NOT_VALID
    | {
        409: {"description": "group_full or pending_limit_reached"},
        422: {"description": "invalid body"},
    },
)
def accept_invite(body: InviteToken, me: RequireProfile, db: DbSession):
    """Join the group behind a group link, or send a friend request to the
    owner of a personal link. Safe to retry: never joins or asks twice.
    """
    return service.accept(db, me.user_id, body.token)


@router.get("/me/invite", response_model=InviteOut | None, responses=COMMON)
def read_personal_link(me: RequireProfile, db: DbSession) -> InviteOut | None:
    """The caller's current personal link, or null if they have none."""
    return service.get_personal_link(db, me.user_id)


@router.post(
    "/me/invite",
    response_model=InviteOut,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON | {422: {"description": "bad preset"}},
)
def replace_personal_link(
    body: PersonalInviteCreate, me: RequireProfile, db: DbSession
) -> InviteOut:
    """Make a new personal link. The previous one, if any, stops working."""
    return service.replace_personal_link(db, me.user_id, body)


@router.delete("/me/invite", status_code=status.HTTP_204_NO_CONTENT, responses=COMMON)
def withdraw_personal_link(me: RequireProfile, db: DbSession):
    """Withdraw the caller's personal link. Repeating it is harmless."""
    service.withdraw_personal_link(db, me.user_id)
