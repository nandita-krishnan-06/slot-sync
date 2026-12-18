"""Delete my account (Task 039; plan approved by the owner on 18 December 2026).

GET /api/v1/me/deletion shows what deleting will do: each group the caller
owns and who inherits it, using the same rule as the hand-over trigger
(decision 066, Task 032c). DELETE /api/v1/me deletes the account at once and
for good (plan D2) once the caller types their own username (D3).

The API deletes the Supabase Auth user (D1). Decision 052's trigger then
removes app.users, and everything cascades from it inside that one database
transaction. The photo file is removed afterwards, best effort (D5); the
hourly sweep removes it if that fails.
"""

import logging
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.accounts.auth_admin import AuthAdmin, AuthAdminUnavailable, get_auth_admin
from app.db.session import DbSession
from app.groups.models import Group, GroupMember
from app.photos import service as photos
from app.photos.models import ProfilePhoto
from app.profiles.dependencies import RequireProfile
from app.profiles.models import Profile
from app.relationships.router import no_store

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/me", tags=["account"], dependencies=[Depends(no_store)]
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}


class Heir(BaseModel):
    username: str
    display_name: str


class OwnedGroup(BaseModel):
    """A group the caller owns. `heir` is null when nobody else is in it, so
    deleting the account deletes the group."""

    id: uuid.UUID
    name: str
    heir: Heir | None


class DeletionPreview(BaseModel):
    username: str
    owned_groups: list[OwnedGroup]


class DeleteAccount(BaseModel):
    """Body of DELETE /api/v1/me."""

    model_config = ConfigDict(extra="forbid")

    confirm_username: str = Field(max_length=64)


def _heir(db: Session, group_id: uuid.UUID, me: uuid.UUID) -> Heir | None:
    # Same order as app.hand_over_groups_on_profile_delete().
    row = db.execute(
        select(Profile.username, Profile.display_name)
        .join(GroupMember, GroupMember.user_id == Profile.user_id)
        .where(GroupMember.group_id == group_id, GroupMember.user_id != me)
        .order_by(GroupMember.joined_at, GroupMember.user_id)
        .limit(1)
    ).first()
    return Heir(username=row.username, display_name=row.display_name) if row else None


@router.get("/deletion", response_model=DeletionPreview, responses=COMMON)
def preview_deletion(me: RequireProfile, db: DbSession) -> DeletionPreview:
    """What deleting the caller's account would do to the groups they own."""
    groups = db.scalars(
        select(Group).where(Group.owner_id == me.user_id).order_by(Group.name, Group.id)
    ).all()
    return DeletionPreview(
        username=me.username,
        owned_groups=[
            OwnedGroup(id=g.id, name=g.name, heir=_heir(db, g.id, me.user_id))
            for g in groups
        ],
    )


def _auth_admin() -> AuthAdmin:
    try:
        return get_auth_admin()
    except AuthAdminUnavailable as exc:
        logger.warning("account deletion unavailable: %s", exc)
        raise HTTPException(
            status_code=503, detail={"code": "deletion_unavailable"}
        ) from None


AuthAdminDep = Annotated[AuthAdmin, Depends(_auth_admin)]


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=COMMON
    | {
        422: {"description": "confirmation_mismatch: not the caller's username"},
        503: {"description": "deletion_unavailable: try again later"},
    },
)
def delete_my_account(
    body: DeleteAccount, me: RequireProfile, db: DbSession, auth: AuthAdminDep
) -> Response:
    """Delete the caller's account and all their data, immediately and for good."""
    if body.confirm_username.strip().lower() != me.username:
        raise HTTPException(
            status_code=422,
            detail={"code": "confirmation_mismatch", "field": "confirm_username"},
        )
    user_id = me.user_id
    photo = db.get(ProfilePhoto, user_id)
    photo_path = photo.object_path if photo else None
    # End this session's transaction before the trigger deletes the rows.
    db.rollback()
    try:
        auth.delete_user(user_id)
    except AuthAdminUnavailable as exc:
        logger.warning("account deletion failed: %s", exc)
        raise HTTPException(
            status_code=503, detail={"code": "deletion_unavailable"}
        ) from None
    if photo_path:
        photos.delete_file_quietly(photo_path)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
