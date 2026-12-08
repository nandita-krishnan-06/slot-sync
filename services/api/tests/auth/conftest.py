"""Throwaway ES256 keys and token helpers. Nothing here touches the network."""

import json
import time
import uuid
from collections.abc import Callable
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jwt import PyJWK

from app.auth.jwt import AuthenticationError, TokenVerifier

ISSUER = "http://127.0.0.1:54321/auth/v1"
AUDIENCE = "authenticated"
KID = "test-key-1"


def make_jwk(private_key: ec.EllipticCurvePrivateKey, kid: str) -> dict[str, Any]:
    jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(private_key.public_key()))
    jwk.update({"kid": kid, "alg": "ES256", "use": "sig"})
    return jwk


@pytest.fixture(scope="session")
def signing_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="session")
def other_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="session")
def jwks(signing_key) -> dict[str, Any]:
    return {"keys": [make_jwk(signing_key, KID)]}


@pytest.fixture
def resolver(jwks) -> Callable[[str], PyJWK]:
    keys = {k["kid"]: PyJWK(k) for k in jwks["keys"]}

    def resolve(kid: str) -> PyJWK:
        if kid not in keys:
            raise AuthenticationError("unknown signing key id")
        return keys[kid]

    return resolve


@pytest.fixture
def verifier(resolver) -> TokenVerifier:
    return TokenVerifier(
        issuer=ISSUER, audience=AUDIENCE, algorithms=["ES256"], key_resolver=resolver
    )


def valid_claims(**overrides: Any) -> dict[str, Any]:
    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": str(uuid.uuid4()),
        "role": "authenticated",
        "email": "student@example.test",
        "session_id": str(uuid.uuid4()),
        "is_anonymous": False,
        "iat": now,
        "exp": now + 3600,
    }
    claims.update(overrides)
    return {k: v for k, v in claims.items() if v is not None}


@pytest.fixture
def make_token(signing_key) -> Callable[..., str]:
    def make(
        claims: dict[str, Any] | None = None, *, key=None, kid: str | None = KID
    ) -> str:
        headers = {"kid": kid} if kid is not None else {}
        return jwt.encode(
            claims if claims is not None else valid_claims(),
            key or signing_key,
            algorithm="ES256",
            headers=headers,
        )

    return make


def public_pem(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
