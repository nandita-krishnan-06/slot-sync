"""Verification of Supabase Auth access tokens.

FastAPI trusts a request's identity only after every check here passes. The
checks follow the plan in Task 021: an allow-listed asymmetric algorithm chosen
by the server (never by the token), a signature from a key Supabase publishes
in its JWKS, the exact issuer, the `authenticated` audience and role, expiry
and issue time, and a UUID subject.

All failures raise AuthenticationError. Its `reason` is for debug logs only;
callers must not show it to clients.
"""

from __future__ import annotations

import json
import logging
import threading
import time
import urllib.request
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import jwt
from jwt import PyJWK, PyJWKSet

logger = logging.getLogger(__name__)

MAX_TOKEN_BYTES = 8192
REQUIRED_CLAIMS = ("exp", "iat", "sub", "aud", "iss", "role")


class AuthenticationError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """The verified identity of the caller. Built only by TokenVerifier."""

    id: uuid.UUID
    email: str | None
    session_id: str | None


KeyResolver = Callable[[str], PyJWK]


class JwksKeyResolver:
    """Fetches and caches Supabase's public signing keys.

    Keys are cached for `cache_seconds`. An unknown `kid` triggers at most one
    refetch per `min_refetch_seconds`, so tokens with random key ids cannot
    make the API hammer the Auth server.
    """

    def __init__(
        self,
        jwks_url: str,
        *,
        cache_seconds: float = 600,
        min_refetch_seconds: float = 60,
        timeout_seconds: float = 5,
        fetch: Callable[[str, float], dict[str, Any]] | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._jwks_url = jwks_url
        self._cache_seconds = cache_seconds
        self._min_refetch_seconds = min_refetch_seconds
        self._timeout_seconds = timeout_seconds
        self._fetch = fetch or _fetch_json
        self._clock = clock
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at: float | None = None
        self._lock = threading.Lock()

    def __call__(self, kid: str) -> PyJWK:
        with self._lock:
            now = self._clock()
            stale = (
                self._fetched_at is None or now - self._fetched_at > self._cache_seconds
            )
            may_refetch = (
                self._fetched_at is None
                or now - self._fetched_at >= self._min_refetch_seconds
            )
            if stale or (kid not in self._keys and may_refetch):
                # On failure, keep serving any cached keys.
                self._refresh(now)
            key = self._keys.get(kid)
        if key is None:
            raise AuthenticationError("unknown signing key id")
        return key

    def _refresh(self, now: float) -> None:
        # Record the attempt either way, which also rate-limits retries.
        self._fetched_at = now
        try:
            data = self._fetch(self._jwks_url, self._timeout_seconds)
            key_set = PyJWKSet.from_dict(data)
        except (
            OSError,
            ValueError,
            jwt.PyJWTError,
        ) as exc:  # network, JSON, key format
            logger.warning("could not load signing keys: %s", type(exc).__name__)
            return
        self._keys = {k.key_id: k for k in key_set.keys if k.key_id}


def _fetch_json(url: str, timeout: float) -> dict[str, Any]:
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


class TokenVerifier:
    def __init__(
        self,
        *,
        issuer: str,
        audience: str,
        algorithms: list[str],
        key_resolver: KeyResolver,
        leeway_seconds: int = 30,
        clock: Callable[[], float] = time.time,
    ) -> None:
        if not algorithms or any(
            a.upper().startswith(("HS", "NONE")) for a in algorithms
        ):
            raise ValueError("only asymmetric JWT algorithms may be allowed")
        self._issuer = issuer
        self._audience = audience
        self._algorithms = list(algorithms)
        self._resolve_key = key_resolver
        self._leeway = leeway_seconds
        self._clock = clock

    def verify(self, token: str) -> AuthenticatedUser:
        if len(token.encode("utf-8", errors="ignore")) > MAX_TOKEN_BYTES:
            raise AuthenticationError("token too large")

        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as exc:
            raise AuthenticationError("malformed token") from exc

        # The server's allow-list decides the algorithm, never the token.
        if header.get("alg") not in self._algorithms:
            raise AuthenticationError("algorithm not allowed")
        kid = header.get("kid")
        if not isinstance(kid, str) or not kid:
            raise AuthenticationError("missing key id")

        key = self._resolve_key(kid)
        if key.algorithm_name not in self._algorithms:
            raise AuthenticationError("signing key algorithm not allowed")

        try:
            claims = jwt.decode(
                token,
                key=key.key,
                algorithms=self._algorithms,
                audience=self._audience,
                issuer=self._issuer,
                leeway=self._leeway,
                options={"require": list(REQUIRED_CLAIMS)},
            )
        except jwt.PyJWTError as exc:
            raise AuthenticationError(f"invalid token: {type(exc).__name__}") from exc

        iat = claims["iat"]
        if not isinstance(iat, int | float) or iat > self._clock() + self._leeway:
            raise AuthenticationError("issued in the future")
        if claims["role"] != "authenticated":
            raise AuthenticationError("role not allowed")
        if claims.get("is_anonymous") is True:
            raise AuthenticationError("anonymous sessions not allowed")
        try:
            user_id = uuid.UUID(str(claims["sub"]))
        except ValueError as exc:
            raise AuthenticationError("subject is not a UUID") from exc

        email = claims.get("email")
        session_id = claims.get("session_id")
        return AuthenticatedUser(
            id=user_id,
            email=email if isinstance(email, str) else None,
            session_id=session_id if isinstance(session_id, str) else None,
        )
