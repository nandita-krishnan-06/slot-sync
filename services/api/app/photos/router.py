"""Profile photo endpoints (Task 033a; plan decisions D2, D4 and D5).

The upload is the image file's raw bytes, like timetable extraction
(decision 080), so no form parser is needed. The image is decoded and
re-encoded before anything is stored, which drops all metadata.
"""

import logging
import math

from fastapi import APIRouter, Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from app.core.rate_limit import RateLimiter
from app.db.session import DbSession
from app.photos import service
from app.photos.image import MAX_BYTES, ImageRejected
from app.photos.schemas import PhotoOut
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/me", tags=["photos"], dependencies=[Depends(no_store)]
)

# Ten uploads per person in any rolling hour (D4).
upload_limiter = RateLimiter(limit=10, window=3600)

_REJECTED_STATUS = {
    "too_large": 413,
    "too_many_pixels": 413,
    "unsupported_type": 415,
    "unreadable": 422,
}

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
}


async def _read_capped(request: Request) -> bytes:
    """The body, refused with 413 as soon as it passes MAX_BYTES."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > MAX_BYTES:
        raise service.error(413, "too_large")
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_BYTES:
            raise service.error(413, "too_large")
        chunks.append(chunk)
    return b"".join(chunks)


def _photo_out(db, me) -> PhotoOut:
    return PhotoOut(
        photo_url=service.own_photo_url(db, me),
        photo_visibility=service.photo_audience(db, me),
    )


@router.get("/photo", response_model=PhotoOut, responses=COMMON)
def read_photo(me: RequireProfile, db: DbSession) -> PhotoOut:
    """The caller's photo URL, if any, and who may see it."""
    return _photo_out(db, me.user_id)


@router.put(
    "/photo",
    response_model=PhotoOut,
    responses=COMMON
    | {
        413: {"description": "too_large (over 5 MB) or too_many_pixels"},
        415: {"description": "unsupported_type (PNG, JPEG or WebP only)"},
        422: {"description": "unreadable (a damaged or truncated image)"},
        429: {"description": "rate_limited, with Retry-After in seconds"},
        503: {"description": "photo_storage_unavailable"},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "description": "The image file's bytes. The type is read from the "
            "bytes themselves; the Content-Type header is not trusted.",
            "content": {
                media: {"schema": {"type": "string", "format": "binary"}}
                for media in ("image/png", "image/jpeg", "image/webp")
            },
        }
    },
)
async def upload_photo(request: Request, me: RequireProfile, db: DbSession) -> PhotoOut:
    """Replace the caller's photo. It is cropped to a square, resized to
    256 x 256 and stored as WebP without any metadata."""
    wait = upload_limiter.try_acquire(me.user_id)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail={"code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )
    data = await _read_capped(request)
    try:
        await run_in_threadpool(service.upload, db, me.user_id, data)
    except ImageRejected as exc:
        logger.info("photo upload rejected: %s", exc.code)
        raise service.error(_REJECTED_STATUS[exc.code], exc.code) from None
    return await run_in_threadpool(_photo_out, db, me.user_id)


@router.delete(
    "/photo",
    response_model=PhotoOut,
    responses=COMMON | {404: {"description": "photo_not_found"}},
)
def remove_photo(me: RequireProfile, db: DbSession) -> PhotoOut:
    """Remove the caller's photo; everyone sees the default avatar again."""
    service.remove(db, me.user_id)
    return _photo_out(db, me.user_id)
