"""Timetable extraction endpoints (Task 027c, decisions D3, D4, D9, D11, D12).

Both endpoints return a proposal for the student to review in the
milestone 9 editor. Neither writes to the database: saving goes through
PUT /me/semesters/{id}/classes like any hand-made edit (decision D5).

Privacy (decision D4): the image and the pasted text stay in memory for the
length of the request. Nothing is stored, and the log line for a request
records only counts, the layout and how long it took, never subject or
classroom text.
"""

import asyncio
import base64
import binascii
import concurrent.futures
import logging
import math
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.db.session import DbSession
from app.extraction import limits
from app.extraction import service as extraction
from app.extraction.image import MAX_BYTES, ImageRejected
from app.extraction.model import Proposal
from app.extraction.schemas import MAX_WORDS_BODY, ExtractionOut, TextIn, WordsIn
from app.profiles.dependencies import RequireProfile
from app.relationships.router import no_store
from app.timetable.service import error, get_owned

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1", tags=["extraction"], dependencies=[Depends(no_store)]
)

# OCR runs on its own small pool so that slow images cannot starve the
# threads FastAPI uses for every other request.
_ocr_pool = concurrent.futures.ThreadPoolExecutor(
    max_workers=limits.MAX_CONCURRENT_OCR, thread_name_prefix="ocr"
)

_REJECTED_STATUS = {
    "too_large": 413,
    "too_many_pixels": 413,
    "unsupported_type": 415,
    "unreadable": 422,
}

COMMON = {
    401: {"description": "Not authenticated"},
    403: {"description": "profile_required"},
    404: {"description": "semester_not_found (also someone else's)"},
    409: {"description": "semester_ended (ended semesters are read-only)"},
    429: {"description": "rate_limited, with Retry-After in seconds"},
}


def _rate_limit(limiter: limits.RateLimiter, person: uuid.UUID) -> None:
    wait = limiter.try_acquire(person)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail={"code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )


def _check_semester(db: Session, me: uuid.UUID, semester_id: uuid.UUID) -> None:
    """Extraction feeds an edit, so it needs a semester the caller may edit.
    No row lock: nothing is written, and the save that follows checks again."""
    semester = get_owned(db, me, semester_id)
    if semester.ended_at is not None:
        raise error(409, "semester_ended")


def _log(kind: str, outcome: str, started: float, proposal: Proposal | None = None):
    # Counts and timings only (decision D4).
    elapsed = round((time.monotonic() - started) * 1000)
    if proposal is None:
        logger.info("extraction kind=%s outcome=%s ms=%d", kind, outcome, elapsed)
        return
    flagged = sum(1 for c in proposal.classes if c.flags)
    logger.info(
        "extraction kind=%s outcome=%s layout=%s classes=%d flagged=%d ms=%d",
        kind,
        outcome,
        proposal.layout,
        len(proposal.classes),
        flagged,
        elapsed,
    )


async def _read_capped(request: Request, cap: int = MAX_BYTES) -> bytes:
    """The request body, refused with 413 as soon as it passes `cap`,
    so an oversized upload is never held in memory whole."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > cap:
        raise error(413, "too_large")
    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > cap:
            raise error(413, "too_large")
        chunks.append(chunk)
    return b"".join(chunks)


async def _run_ocr(data: bytes) -> Proposal:
    return await _run_limited(extraction.extract_image, data)


async def _run_limited(job, *args) -> Proposal:
    """Run extraction with at most MAX_CONCURRENT_OCR at once in this process.

    A job that passes the time limit gets a 503, but Python cannot stop a
    running thread, so its slot is only freed when it really finishes. That
    keeps a burst of slow images from piling up more work than the server
    can hold in memory.
    """
    if not limits.ocr_slots.acquire(blocking=False):
        raise HTTPException(
            status_code=503,
            detail={"code": "extraction_busy"},
            headers={"Retry-After": "5"},
        )
    try:
        future = _ocr_pool.submit(job, *args)
    except BaseException:
        limits.ocr_slots.release()
        raise
    future.add_done_callback(lambda _: limits.ocr_slots.release())
    try:
        return await asyncio.wait_for(
            asyncio.wrap_future(future), timeout=limits.OCR_TIMEOUT_SECONDS
        )
    except TimeoutError:
        raise HTTPException(
            status_code=503,
            detail={"code": "extraction_timeout"},
            headers={"Retry-After": "30"},
        ) from None


@router.post(
    "/me/semesters/{semester_id}/extract",
    response_model=ExtractionOut,
    responses=COMMON
    | {
        413: {"description": "too_large (over 8 MB) or too_many_pixels"},
        415: {"description": "unsupported_type (PNG, JPEG or WebP only)"},
        422: {"description": "unreadable (a damaged or truncated image)"},
        503: {
            "description": "extraction_busy, extraction_timeout, or "
            "extraction_unavailable when image reading is switched off"
        },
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
async def extract_from_image(
    semester_id: uuid.UUID, request: Request, me: RequireProfile, db: DbSession
) -> ExtractionOut:
    """Read a photo or screenshot of a timetable and propose classes.

    Nothing is saved. A layout the reader does not recognise returns
    `layout: "not_recognised"` with no classes, never a guess.
    """
    started = time.monotonic()
    if not get_settings().extraction_images:
        # Before the rate limit and the body: a switched-off reader costs nothing.
        raise error(503, "extraction_unavailable")
    _rate_limit(limits.image_limiter, me.user_id)
    await run_in_threadpool(_check_semester, db, me.user_id, semester_id)
    # Give the connection back to the pool before the slow part.
    await run_in_threadpool(db.close)
    data = await _read_capped(request)
    try:
        proposal = await _run_ocr(data)
    except ImageRejected as exc:
        _log("image", exc.code, started)
        raise error(_REJECTED_STATUS[exc.code], exc.code) from None
    except HTTPException as exc:
        _log("image", exc.detail["code"], started)
        raise
    _log("image", "ok", started, proposal)
    return ExtractionOut.of(proposal)


@router.post(
    "/me/semesters/{semester_id}/extract-text",
    response_model=ExtractionOut,
    responses=COMMON | {422: {"description": "invalid body"}},
)
def extract_from_text(
    semester_id: uuid.UUID, body: TextIn, me: RequireProfile, db: DbSession
) -> ExtractionOut:
    """Read a pasted timetable (spreadsheet cells, a web table, or lines
    like "Mon 9:00-10:00 Physics") and propose classes. Nothing is saved."""
    started = time.monotonic()
    _rate_limit(limits.text_limiter, me.user_id)
    _check_semester(db, me.user_id, semester_id)
    proposal = extraction.extract_text(body.text)
    _log("text", "ok", started, proposal)
    return ExtractionOut.of(proposal)


def _inline(schema: dict) -> dict:
    """A JSON schema with its local $defs written in place, for a request
    body declared by hand (the body is read with a size cap, not by
    FastAPI, so the model is not registered in components)."""
    defs = schema.pop("$defs", {})

    def walk(node):
        if isinstance(node, dict):
            ref = node.get("$ref", "")
            if ref.startswith("#/$defs/"):
                return walk(dict(defs[ref.removeprefix("#/$defs/")]))
            return {k: walk(v) for k, v in node.items()}
        if isinstance(node, list):
            return [walk(v) for v in node]
        return node

    return walk(schema)


@router.post(
    "/me/semesters/{semester_id}/extract-words",
    response_model=ExtractionOut,
    responses=COMMON
    | {
        413: {"description": "too_large (body or image) or too_many_pixels"},
        415: {"description": "unsupported_type (PNG, JPEG or WebP only)"},
        422: {"description": "invalid body, or unreadable image"},
        503: {"description": "extraction_busy or extraction_timeout"},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {"schema": _inline(WordsIn.model_json_schema())}
            },
        }
    },
)
async def extract_from_words(
    semester_id: uuid.UUID, request: Request, me: RequireProfile, db: DbSession
) -> ExtractionOut:
    """Work out a timetable from words the student's browser read in an
    image (Task 038b), plus a shrunk copy of that image for its table lines.

    The text reading, the slow part, happened on the student's device, so
    this works even while server image reading is switched off. Nothing is
    saved, and nothing is logged but counts, as with the other endpoints.
    """
    started = time.monotonic()
    _rate_limit(limits.words_limiter, me.user_id)
    await run_in_threadpool(_check_semester, db, me.user_id, semester_id)
    await run_in_threadpool(db.close)
    raw = await _read_capped(request, MAX_WORDS_BODY)
    try:
        body = WordsIn.model_validate_json(raw)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors(include_url=False)) from None
    try:
        data = base64.b64decode(body.image, validate=True)
    except (binascii.Error, ValueError):
        _log("words", "unreadable", started)
        raise error(422, "unreadable") from None
    words = [(w.text, w.box, w.score) for w in body.words]
    try:
        proposal = await _run_limited(
            extraction.extract_words, data, body.width, body.height, words
        )
    except ImageRejected as exc:
        _log("words", exc.code, started)
        raise error(_REJECTED_STATUS[exc.code], exc.code) from None
    except HTTPException as exc:
        _log("words", exc.detail["code"], started)
        raise
    _log("words", "ok", started, proposal)
    return ExtractionOut.of(proposal)
