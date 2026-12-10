import uuid

from fastapi import APIRouter, Depends, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.busy_blocks import service
from app.busy_blocks.schemas import BusyBlockIn, BusyBlockOut
from app.db.session import DbSession
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

PREFIX = "/api/v1/me/busy-blocks"

router = APIRouter(
    prefix=PREFIX, tags=["busy blocks"], dependencies=[Depends(no_store)]
)

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}
NOT_FOUND = {404: {"description": "busy_block_not_found (also someone else's)"}}
INVALID = {
    422: {
        "description": "block_too_long, date_too_far_back, date_too_far_ahead, or "
        "an invalid body (reported without echoing the submitted values)"
    }
}


async def private_validation_errors(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    """Validation errors without the submitted values on busy-block routes.

    FastAPI's default 422 repeats each invalid input, which here could be a
    private label. Clients, proxies or error trackers may record error
    bodies, so these routes report only where and why (Task 029 D10).
    """
    if request.url.path.startswith(PREFIX):
        errors = [
            {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
            for e in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": errors})
    return await request_validation_exception_handler(request, exc)


@router.get("", response_model=list[BusyBlockOut], responses=COMMON)
def list_busy_blocks(me: RequireProfile, db: DbSession) -> list[BusyBlockOut]:
    """The caller's private busy blocks, by start. Only the owner sees them."""
    return service.list_blocks(db, me.user_id)


@router.post(
    "",
    response_model=BusyBlockOut,
    status_code=status.HTTP_201_CREATED,
    responses=COMMON | INVALID | {409: {"description": "too_many_busy_blocks (500)"}},
)
def add_busy_block(
    body: BusyBlockIn, me: RequireProfile, db: DbSession
) -> BusyBlockOut:
    """Add a private commitment. It counts as Busy time in regular and exam
    periods; nobody else ever sees its label or that it is a block."""
    return service.add_block(db, me.user_id, body)


@router.put(
    "/{block_id}",
    response_model=BusyBlockOut,
    responses=COMMON | NOT_FOUND | INVALID,
)
def replace_busy_block(
    block_id: uuid.UUID, body: BusyBlockIn, me: RequireProfile, db: DbSession
) -> BusyBlockOut:
    """Change a block's times, zone or label."""
    return service.replace_block(db, me.user_id, block_id, body)


@router.delete(
    "/{block_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=COMMON | NOT_FOUND,
)
def delete_busy_block(block_id: uuid.UUID, me: RequireProfile, db: DbSession):
    """Delete a block."""
    service.delete_block(db, me.user_id, block_id)
