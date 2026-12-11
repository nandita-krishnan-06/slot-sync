import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.rate_limit import RateLimiter
from app.db.session import DbSession
from app.notifications import service
from app.notifications.schemas import (
    NotificationPage,
    Preferences,
    PreferencesUpdate,
    ReadAll,
    UnreadCount,
)
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

router = APIRouter(
    prefix="/api/v1", tags=["notifications"], dependencies=[Depends(no_store)]
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
NOT_FOUND = {404: {"description": "notification_not_found"}}

# Notification reads per person in any rolling minute (plan D8). The web app
# asks for the count on page loads and every two minutes while visible.
READS_PER_MINUTE = 60
read_limiter = RateLimiter(READS_PER_MINUTE, 60)


def read_rate_limit(me: RequireProfile) -> None:
    wait = read_limiter.try_acquire(me.user_id)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail={"code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )


LIMITED = COMMON | {429: {"description": "rate_limited"}}


@router.get(
    "/notifications",
    response_model=NotificationPage,
    responses=LIMITED | {422: {"description": "invalid_cursor"}},
    dependencies=[Depends(read_rate_limit)],
)
def list_notifications(
    me: RequireProfile,
    db: DbSession,
    cursor: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=service.PAGE_SIZE, ge=1, le=service.PAGE_SIZE),
) -> NotificationPage:
    """The caller's notifications, newest first, as they read now."""
    return service.list_notifications(db, me.user_id, cursor, limit)


@router.get(
    "/notifications/unread-count",
    response_model=UnreadCount,
    responses=LIMITED,
    dependencies=[Depends(read_rate_limit)],
)
def unread_count(me: RequireProfile, db: DbSession) -> UnreadCount:
    return service.unread_count(db, me.user_id)


@router.post(
    "/notifications/read-all",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND,
)
def mark_all_read(body: ReadAll, me: RequireProfile, db: DbSession) -> None:
    service.mark_all_read(db, me.user_id, body.up_to)


@router.post(
    "/notifications/{notification_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND,
)
def mark_read(notification_id: uuid.UUID, me: RequireProfile, db: DbSession) -> None:
    service.mark_read(db, me.user_id, notification_id)


@router.get(
    "/me/notification-preferences", response_model=Preferences, responses=COMMON
)
def read_preferences(me: RequireProfile, db: DbSession) -> Preferences:
    return service.get_preferences(db, me.user_id)


@router.put(
    "/me/notification-preferences", response_model=Preferences, responses=COMMON
)
def update_preferences(
    body: PreferencesUpdate, me: RequireProfile, db: DbSession
) -> Preferences:
    """Turn event types on or off. Off stops new ones; nothing is hidden."""
    return service.set_preferences(db, me.user_id, body)
