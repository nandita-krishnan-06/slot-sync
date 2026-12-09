from typing import Annotated

from fastapi import APIRouter, Depends, Path, Response, status

from app.db.session import DbSession
from app.profiles.dependencies import RequireProfile
from app.relationships import service
from app.relationships.schemas import (
    BlockedOut,
    FriendOut,
    FriendRequestCreate,
    FriendRequestsOut,
    PersonCard,
)


def no_store(response: Response) -> None:
    # Every response describes one signed-in person's relationships.
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/v1", tags=["people"], dependencies=[Depends(no_store)])

Username = Annotated[str, Path(min_length=1, max_length=64)]

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
NOT_FOUND = {404: {"description": "person_not_found"}}
REQUEST_NOT_FOUND = {404: {"description": "person_not_found or request_not_found"}}


@router.get(
    "/people/{username}", response_model=PersonCard, responses=COMMON | NOT_FOUND
)
def read_person(username: Username, me: RequireProfile, db: DbSession) -> PersonCard:
    """Look a person up by exact username (case-insensitive).

    Friends also receive profile `details`; everyone else gets the card only.
    """
    return service.get_person(db, me.user_id, username)


@router.get("/friend-requests", response_model=FriendRequestsOut, responses=COMMON)
def list_friend_requests(me: RequireProfile, db: DbSession) -> FriendRequestsOut:
    """The caller's pending incoming and outgoing requests, newest first."""
    return service.list_requests(db, me.user_id)


@router.post(
    "/friend-requests",
    response_model=PersonCard,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON
    | NOT_FOUND
    | {
        409: {
            "description": "already_friends, request_exists, "
            "incoming_request_exists, pending_limit_reached or you_blocked"
        },
        422: {"description": "self_request or invalid body"},
    },
)
def send_friend_request(
    body: FriendRequestCreate, me: RequireProfile, db: DbSession
) -> PersonCard:
    """Ask someone to be friends. Friendship starts only when they accept.

    If they have already asked the caller, this is refused with
    incoming_request_exists: accept theirs instead (decision D2).
    """
    return service.send_request(db, me.user_id, body.username)


@router.post(
    "/friend-requests/{username}/accept",
    response_model=PersonCard,
    responses=COMMON | REQUEST_NOT_FOUND,
)
def accept_friend_request(
    username: Username, me: RequireProfile, db: DbSession
) -> PersonCard:
    """Accept a request this person sent. Repeating it after success is harmless."""
    return service.accept_request(db, me.user_id, username)


@router.post(
    "/friend-requests/{username}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | REQUEST_NOT_FOUND,
)
def decline_friend_request(username: Username, me: RequireProfile, db: DbSession):
    """Decline a request this person sent. They may ask again later (decision D3)."""
    service.decline_request(db, me.user_id, username)


@router.delete(
    "/friend-requests/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | REQUEST_NOT_FOUND,
)
def cancel_friend_request(username: Username, me: RequireProfile, db: DbSession):
    """Withdraw a request the caller sent to this person."""
    service.cancel_request(db, me.user_id, username)


@router.get("/friends", response_model=list[FriendOut], responses=COMMON)
def list_friends(me: RequireProfile, db: DbSession) -> list[FriendOut]:
    """The caller's friends, sorted by display name."""
    return service.list_friends(db, me.user_id)


@router.delete(
    "/friends/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON
    | {404: {"description": "person_not_found or friendship_not_found"}},
)
def remove_friend(username: Username, me: RequireProfile, db: DbSession):
    """End a friendship. Either friend can do this; the other is not asked."""
    service.remove_friend(db, me.user_id, username)


@router.get("/blocks", response_model=list[BlockedOut], responses=COMMON)
def list_blocks(me: RequireProfile, db: DbSession) -> list[BlockedOut]:
    """People the caller has blocked, most recent first."""
    return service.list_blocks(db, me.user_id)


@router.put(
    "/blocks/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND | {422: {"description": "self_block"}},
)
def block_person(username: Username, me: RequireProfile, db: DbSession):
    """Block someone. Ends any friendship or request; they are not told.

    Idempotent: blocking someone already blocked changes nothing.
    """
    service.block(db, me.user_id, username)


@router.delete(
    "/blocks/{username}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | {404: {"description": "block_not_found"}},
)
def unblock_person(username: Username, me: RequireProfile, db: DbSession):
    """Remove the caller's block. Nothing that the block ended comes back."""
    service.unblock(db, me.user_id, username)
