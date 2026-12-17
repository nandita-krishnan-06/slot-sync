"""Whether an email address has a SlotSync account (Task 036, 2026-12-17).

The sign-in page tells people "no account uses this email" instead of a
vague "email or password is incorrect". The owner chose this knowing it lets
anyone check whether an address is registered (account enumeration). To keep
that slow, lookups are limited per address and in total.

SlotSync stores no email addresses: app.users keeps a SHA-256 of the
lower-cased address, filled in from the verified token whenever someone uses
the API. So an account counts once it has signed in at least once.
"""

import hashlib
import math
import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from app.core.rate_limit import RateLimiter
from app.db.session import DbSession
from app.users.models import User

router = APIRouter(prefix="/api/v1", tags=["accounts"])

PER_ADDRESS_PER_HOUR = 10
TOTAL_PER_HOUR = 600
per_address = RateLimiter(PER_ADDRESS_PER_HOUR, 3600)
total = RateLimiter(TOTAL_PER_HOUR, 3600)
_TOTAL_KEY = uuid.UUID(int=0)


def email_hash(email: str) -> str:
    return hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()


class LookupRequest(BaseModel):
    email: Annotated[
        str, Field(min_length=3, max_length=320, pattern=r"^[^\s@]+@[^\s@]+$")
    ]

    @field_validator("email", mode="before")
    @classmethod
    def _strip(cls, value: object) -> object:
        # Pasted addresses often carry spaces; the hash ignores them anyway.
        return value.strip() if isinstance(value, str) else value


class LookupResponse(BaseModel):
    exists: bool


def _limit(limiter: RateLimiter, key: uuid.UUID) -> None:
    wait = limiter.try_acquire(key)
    if wait is not None:
        raise HTTPException(
            status_code=429,
            detail={"code": "rate_limited"},
            headers={"Retry-After": str(max(1, math.ceil(wait)))},
        )


@router.post(
    "/accounts/lookup",
    response_model=LookupResponse,
    responses={429: {"description": "rate_limited, with Retry-After in seconds"}},
)
def lookup_account(body: LookupRequest, db: DbSession) -> LookupResponse:
    """Whether a SlotSync account uses this email. No sign-in needed."""
    digest = email_hash(body.email)
    _limit(total, _TOTAL_KEY)
    _limit(per_address, uuid.UUID(digest[:32]))
    found = db.scalar(select(User.id).where(User.email_hash == digest).limit(1))
    return LookupResponse(exists=found is not None)
