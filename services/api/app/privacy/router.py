import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Path

from app.db.session import DbSession
from app.photos import service as photos
from app.photos.schemas import PhotoVisibilityUpdate
from app.privacy import service
from app.privacy.schemas import (
    GroupVisibilityUpdate,
    OverrideUpdate,
    PrivacyOut,
    PrivacyUpdate,
)
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

router = APIRouter(
    prefix="/api/v1/me/privacy", tags=["privacy"], dependencies=[Depends(no_store)]
)

Username = Annotated[str, Path(min_length=1, max_length=64)]
COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}


@router.get("", response_model=PrivacyOut, responses=COMMON)
def read_privacy(me: RequireProfile, db: DbSession) -> PrivacyOut:
    """The caller's default, each group's setting, and how each person who can
    see them (friends and group co-members) sees them, and why."""
    return service.get_privacy(db, me.user_id)


@router.patch("", response_model=PrivacyOut, responses=COMMON)
def update_privacy(
    body: PrivacyUpdate, me: RequireProfile, db: DbSession
) -> PrivacyOut:
    """Change the global default: full timetable or availability only."""
    return service.set_default(db, me.user_id, body.default_visibility)


@router.put("/photo", response_model=PrivacyOut, responses=COMMON)
def update_photo_visibility(
    body: PhotoVisibilityUpdate, me: RequireProfile, db: DbSession
) -> PrivacyOut:
    """Choose who sees the caller's profile photo: everyone, friends (the
    default) or no one. A block always hides it, whatever this says."""
    photos.set_photo_audience(db, me.user_id, body.photo_visibility)
    return service.get_privacy(db, me.user_id)


@router.put(
    "/overrides/{username}",
    response_model=PrivacyOut,
    responses=COMMON
    | {
        404: {"description": "person_not_found"},
        409: {"description": "no_relationship"},
        422: {"description": "self_override or invalid body"},
    },
)
def set_override(
    username: Username, body: OverrideUpdate, me: RequireProfile, db: DbSession
) -> PrivacyOut:
    """Choose how much one friend or group co-member sees.

    Grants nothing by itself (decision 016).
    """
    return service.set_override(db, me.user_id, username, body.visibility)


@router.delete(
    "/overrides/{username}",
    response_model=PrivacyOut,
    responses=COMMON | {404: {"description": "override_not_found"}},
)
def clear_override(username: Username, me: RequireProfile, db: DbSession) -> PrivacyOut:
    """Remove a per-person setting, so the default applies again."""
    return service.clear_override(db, me.user_id, username)


@router.put(
    "/groups/{group_id}",
    response_model=PrivacyOut,
    responses=COMMON
    | {
        404: {"description": "group_not_found (also when not a member)"},
        422: {"description": "invalid body"},
    },
)
def set_group_visibility(
    group_id: uuid.UUID, body: GroupVisibilityUpdate, me: RequireProfile, db: DbSession
) -> PrivacyOut:
    """Choose what members of one of the caller's groups see of them."""
    return service.set_group_visibility(db, me.user_id, group_id, body.visibility)


@router.delete(
    "/groups/{group_id}",
    response_model=PrivacyOut,
    responses=COMMON | {404: {"description": "group_not_found"}},
)
def clear_group_visibility(
    group_id: uuid.UUID, me: RequireProfile, db: DbSession
) -> PrivacyOut:
    """Let the group inherit the caller's default visibility again."""
    return service.clear_group_visibility(db, me.user_id, group_id)
