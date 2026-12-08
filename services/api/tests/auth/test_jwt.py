import base64
import hashlib
import hmac
import json
import time
import uuid

import pytest

from app.auth.jwt import AuthenticationError, JwksKeyResolver, TokenVerifier
from tests.auth.conftest import KID, public_pem, valid_claims


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def forge(header: dict, claims: dict, signature: bytes = b"") -> str:
    head = b64url(json.dumps(header).encode())
    body = b64url(json.dumps(claims).encode())
    return f"{head}.{body}.{b64url(signature)}"


def test_valid_token_returns_the_user(verifier, make_token):
    claims = valid_claims()
    user = verifier.verify(make_token(claims))
    assert user.id == uuid.UUID(claims["sub"])
    assert user.email == "student@example.test"
    assert user.session_id == claims["session_id"]


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"exp": int(time.time()) - 120}, id="expired"),
        pytest.param({"iat": int(time.time()) + 600}, id="issued-in-future"),
        pytest.param({"iss": "http://evil.example/auth/v1"}, id="wrong-issuer"),
        pytest.param({"iss": "http://127.0.0.1:54321/auth/v1/"}, id="issuer-not-exact"),
        pytest.param({"aud": "anon"}, id="wrong-audience"),
        pytest.param({"role": "anon"}, id="anon-role"),
        pytest.param({"role": "service_role"}, id="service-role"),
        pytest.param({"sub": "not-a-uuid"}, id="non-uuid-subject"),
        pytest.param({"is_anonymous": True}, id="anonymous-session"),
    ],
)
def test_rejects_bad_claims(verifier, make_token, overrides):
    with pytest.raises(AuthenticationError):
        verifier.verify(make_token(valid_claims(**overrides)))


@pytest.mark.parametrize("missing", ["exp", "iat", "sub", "aud", "iss", "role"])
def test_rejects_missing_required_claim(verifier, make_token, missing):
    claims = valid_claims()
    del claims[missing]
    with pytest.raises(AuthenticationError):
        verifier.verify(make_token(claims))


def test_accepts_small_clock_skew(verifier, make_token):
    now = int(time.time())
    verifier.verify(make_token(valid_claims(iat=now + 10, exp=now - 10 + 3600)))
    verifier.verify(make_token(valid_claims(iat=now - 3600, exp=now - 10)))


def test_rejects_signature_from_another_key(verifier, make_token, other_key):
    with pytest.raises(AuthenticationError):
        verifier.verify(make_token(key=other_key))


def test_rejects_tampered_payload(verifier, make_token):
    head, _, sig = make_token().split(".")
    evil = valid_claims(sub=str(uuid.uuid4()))
    with pytest.raises(AuthenticationError):
        verifier.verify(f"{head}.{b64url(json.dumps(evil).encode())}.{sig}")


def test_rejects_unknown_key_id(verifier, make_token):
    with pytest.raises(AuthenticationError):
        verifier.verify(make_token(kid="someone-elses-key"))


def test_rejects_missing_key_id(verifier, make_token):
    with pytest.raises(AuthenticationError):
        verifier.verify(make_token(kid=None))


def test_rejects_alg_none(verifier):
    token = forge({"alg": "none", "typ": "JWT", "kid": KID}, valid_claims())
    with pytest.raises(AuthenticationError):
        verifier.verify(token)


def test_rejects_hs256_signed_with_the_public_key(verifier, signing_key):
    """The classic key-confusion attack: HMAC keyed with the public key."""
    header = {"alg": "HS256", "typ": "JWT", "kid": KID}
    head = b64url(json.dumps(header).encode())
    body = b64url(json.dumps(valid_claims()).encode())
    sig = hmac.new(
        public_pem(signing_key), f"{head}.{body}".encode(), hashlib.sha256
    ).digest()
    with pytest.raises(AuthenticationError):
        verifier.verify(f"{head}.{body}.{b64url(sig)}")


@pytest.mark.parametrize("token", ["", "abc", "a.b", "a.b.c", "....", "Bearer x.y.z"])
def test_rejects_malformed_tokens(verifier, token):
    with pytest.raises(AuthenticationError):
        verifier.verify(token)


def test_rejects_oversized_token(verifier, make_token):
    token = make_token(valid_claims(padding="x" * 9000))
    with pytest.raises(AuthenticationError):
        verifier.verify(token)


@pytest.mark.parametrize("algorithms", [["HS256"], ["ES256", "HS512"], ["none"], []])
def test_verifier_refuses_symmetric_algorithms(resolver, algorithms):
    with pytest.raises(ValueError):
        TokenVerifier(
            issuer="x", audience="y", algorithms=algorithms, key_resolver=resolver
        )


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_jwks_resolver_caches_and_rate_limits_refetches(jwks):
    calls = []
    clock = FakeClock()

    def fetch(url, timeout):
        calls.append(url)
        return jwks

    resolver = JwksKeyResolver("http://jwks", fetch=fetch, clock=clock)
    assert resolver(KID).key_id == KID
    assert resolver(KID).key_id == KID
    assert len(calls) == 1  # cached

    for _ in range(5):  # unknown kids inside the refetch window: no new fetches
        with pytest.raises(AuthenticationError):
            resolver("random-kid")
    assert len(calls) == 1

    clock.now += 61  # window passed: one refetch for an unknown kid
    with pytest.raises(AuthenticationError):
        resolver("random-kid")
    assert len(calls) == 2

    clock.now += 601  # cache expired: refetch even for a known kid
    resolver(KID)
    assert len(calls) == 3


def test_jwks_resolver_keeps_cached_keys_when_fetch_fails(jwks):
    clock = FakeClock()
    responses = [jwks]

    def fetch(url, timeout):
        if responses:
            return responses.pop()
        raise OSError("auth server down")

    resolver = JwksKeyResolver("http://jwks", fetch=fetch, clock=clock)
    resolver(KID)
    clock.now += 700  # stale, refetch fails, cached key still served
    assert resolver(KID).key_id == KID
