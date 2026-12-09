import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path, status

from app.db.session import DbSession
from app.groups import service
from app.groups.schemas import (
    GroupCreate,
    GroupDetail,
    GroupSummary,
    GroupUpdate,
    OwnershipTransfer,
)
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

router = APIRouter(
    prefix="/api/v1/groups", tags=["groups"], dependencies=[Depends(no_store)]
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
NOT_FOUND = {404: {"description": "group_not_found (also when not a member)"}}
OWNER_ONLY = {403: {"description": "profile_required or owner_only"}}


@router.post(
    "",
    response_model=GroupDetail,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | {
        409: {"description": "group_limit_reached"},
        422: {"description": "invalid body"},
    },
)
def create_group(body: GroupCreate, me: RequireProfile, db: DbSession) -> GroupDetail:
    """Create a private group. The caller becomes its owner and first member."""
    return service.create_group(db, me.user_id, body.name)


@router.get("", response_model=list[GroupSummary], responses=COMMON)
def list_groups(me: RequireProfile, db: DbSession) -> list[GroupSummary]:
    """The groups the caller belongs to, sorted by name."""
    return service.list_groups(db, me.user_id)


@router.get("/{group_id}", response_model=GroupDetail, responses=COMMON | NOT_FOUND)
def read_group(group_id: uuid.UUID, me: RequireProfile, db: DbSession) -> GroupDetail:
    """A group and its roster. Members only; everyone else gets 404."""
    return service.get_group(db, me.user_id, group_id)


@router.patch(
    "/{group_id}",
    response_model=GroupDetail,
    responses=COMMON | OWNER_ONLY | NOT_FOUND | {422: {"description": "invalid body"}},
)
def rename_group(
    group_id: uuid.UUID, body: GroupUpdate, me: RequireProfile, db: DbSession
) -> GroupDetail:
    """Rename the group. Owner only."""
    return service.rename_group(db, me.user_id, group_id, body.name)


@router.delete(
    "/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | OWNER_ONLY | NOT_FOUND,
)
def delete_group(group_id: uuid.UUID, me: RequireProfile, db: DbSession):
    """Delete the group for everyone. Owner only, including as the last member."""
    service.delete_group(db, me.user_id, group_id)


@router.post(
    "/{group_id}/leave",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND | {409: {"description": "owner_must_transfer"}},
)
def leave_group(group_id: uuid.UUID, me: RequireProfile, db: DbSession):
    """Leave the group. The owner must transfer ownership or delete it first."""
    service.leave_group(db, me.user_id, group_id)


Username = Annotated[str, Path(min_length=1, max_length=64)]
MEMBER_NOT_FOUND = {
    404: {"description": "group_not_found or member_not_found"},
}


@router.post(
    "/{group_id}/transfer",
    response_model=GroupDetail,
    responses=COMMON
    | OWNER_ONLY
    | MEMBER_NOT_FOUND
    | {422: {"description": "self_transfer or invalid body"}},
)
def transfer_ownership(
    group_id: uuid.UUID, body: OwnershipTransfer, me: RequireProfile, db: DbSession
) -> GroupDetail:
    """Hand the group to another member. The caller becomes an ordinary member."""
    return service.transfer_ownership(db, me.user_id, group_id, body.username)


@router.delete(
    "/{group_id}/members/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON
    | OWNER_ONLY
    | MEMBER_NOT_FOUND
    | {422: {"description": "self_remove"}},
)
def remove_member(
    group_id: uuid.UUID, username: Username, me: RequireProfile, db: DbSession
):
    """Remove a member. Owner only. To leave yourself, transfer or delete first."""
    service.remove_member(db, me.user_id, group_id, username)
