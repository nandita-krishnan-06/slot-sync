from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends

from app.db.session import DbSession
from app.discovery import service
from app.discovery.schemas import SearchIn, SearchOut, SearchPeopleOut
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

router = APIRouter(
    prefix="/api/v1/availability",
    tags=["availability"],
    dependencies=[Depends(no_store)],
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}

# The clock as a dependency, so tests can fix "now" for the date presets.
Now = Annotated[datetime, Depends(service.now_utc)]


@router.get("/people", response_model=SearchPeopleOut, responses=COMMON)
def search_people(me: RequireProfile, db: DbSession) -> SearchPeopleOut:
    """Who the caller may search with: friends and group co-members with
    schedule access, and the caller's groups with those members. People
    with a block in either direction are not offered."""
    return service.people(db, me)


@router.post(
    "/search",
    response_model=SearchOut,
    responses={
        401: {"description": "Not authenticated"},
        403: {
            "description": "profile_required, or participants_unavailable with "
            "`usernames`: picked people the caller may not search with, for any "
            "reason. Nothing is computed for the others."
        },
        422: {
            "description": "empty_selection, range_in_past, range_too_long, "
            "invalid_range, invalid_timezone, invalid_time_filter, or an "
            "invalid body"
        },
    },
)
def search(body: SearchIn, me: RequireProfile, db: DbSession, now: Now) -> SearchOut:
    """Exact windows when everyone picked is confirmed free, and why there
    are no more. Every picked person counts: if anyone cannot be searched,
    the whole search is refused."""
    return service.search(db, me, body, now)
