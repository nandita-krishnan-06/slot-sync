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
def preview_invite(
    body: InviteToken, me: RequireProfile, db: DbSession
) -> InvitePreview:
    """What a link leads to: group name, who shared it, expiry. No roster."""
    return service.preview(db, me.user_id, body.token)


@router.post(
    "/invites/accept",
    response_model=InviteAccepted,
    responses=COMMON
    | NOT_VALID
    | {409: {"description": "group_full"}, 422: {"description": "invalid body"}},
)
def accept_invite(
    body: InviteToken, me: RequireProfile, db: DbSession
) -> InviteAccepted:
    """Join the group behind a link. Safe to retry: never joins twice."""
    return service.accept(db, me.user_id, body.token)
