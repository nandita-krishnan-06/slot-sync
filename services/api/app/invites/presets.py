"""Invitation tokens and the expiry and use-limit presets (decision D3)."""

import re
import secrets
from datetime import timedelta
from typing import Literal

# 16 random bytes = 128 bits, as 22 URL-safe characters.
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{22}$")

ExpiresIn = Literal["1h", "1d", "7d", "30d"]
MaxUses = Literal[1, 10, 50]

EXPIRY: dict[str, timedelta] = {
    "1h": timedelta(hours=1),
    "1d": timedelta(days=1),
    "7d": timedelta(days=7),
    "30d": timedelta(days=30),
}
DEFAULT_EXPIRES_IN: ExpiresIn = "7d"

# Personal links offer longer lives, including none, because they are meant
# to sit on a profile or a printed QR code (D3, D9).
PersonalExpiresIn = Literal["1d", "7d", "30d"]
DEFAULT_PERSONAL_EXPIRES_IN: PersonalExpiresIn = "30d"


def new_token() -> str:
    """A fresh unguessable token from the operating system's secure source."""
    token = secrets.token_urlsafe(16)
    assert TOKEN_RE.fullmatch(token)
    return token
