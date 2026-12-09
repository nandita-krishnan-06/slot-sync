"""Fixtures for tests against a real database (local Supabase in CI).

These tests are marked `integration` and are excluded from the default pytest
run. They need, from the environment or the local .env files:
  INTEGRATION_ADMIN_DATABASE_URL  admin connection (postgres role)
  DATABASE_URL                    slotsync_app connection
  MIGRATION_DATABASE_URL          slotsync_migrator connection
and a database already bootstrapped and migrated to head.
"""

import os
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path

import jwt
import psycopg
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from jwt import PyJWK

from app.auth.jwt import TokenVerifier
from app.main import app
from tests.auth.conftest import AUDIENCE, ISSUER, KID, make_jwk, valid_claims

API_DIR = Path(__file__).resolve().parents[2]
load_dotenv(API_DIR / ".env", override=False)
load_dotenv(API_DIR / ".env.migrations", override=False)

LOCAL_ADMIN_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"


def libpq_url(sqlalchemy_url: str) -> str:
    return sqlalchemy_url.replace("postgresql+psycopg://", "postgresql://", 1)


def required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        pytest.fail(f"{name} must be set for integration tests")
    return value


@pytest.fixture
def admin() -> Iterator[psycopg.Connection]:
    url = os.environ.get("INTEGRATION_ADMIN_DATABASE_URL", LOCAL_ADMIN_URL)
    with psycopg.connect(url, autocommit=True) as conn:
        yield conn


@pytest.fixture
def app_conn() -> Iterator[psycopg.Connection]:
    with psycopg.connect(libpq_url(required("DATABASE_URL")), autocommit=True) as conn:
        yield conn


@pytest.fixture
def migrator_conn() -> Iterator[psycopg.Connection]:
    url = libpq_url(required("MIGRATION_DATABASE_URL"))
    with psycopg.connect(url, autocommit=True) as conn:
        yield conn


# API clients with tokens signed by a throwaway key and verified by a test
# TokenVerifier: these need the database but not Supabase Auth.


@pytest.fixture(scope="module")
def signing_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture
def client(signing_key) -> Iterator[TestClient]:
    key = PyJWK(make_jwk(signing_key, KID))
    with TestClient(app) as test_client:  # real engine and database
        app.state.token_verifier = TokenVerifier(
            issuer=ISSUER,
            audience=AUDIENCE,
            algorithms=["ES256"],
            key_resolver=lambda kid: key,
        )
        yield test_client


@pytest.fixture
def new_user(signing_key, app_conn) -> Iterator[Callable[[], dict[str, str]]]:
    """Returns auth headers for a fresh synthetic user; deletes their rows after."""
    created: list[str] = []

    def make() -> dict[str, str]:
        user_id = str(uuid.uuid4())
        created.append(user_id)
        token = jwt.encode(
            valid_claims(sub=user_id),
            signing_key,
            algorithm="ES256",
            headers={"kid": KID},
        )
        return {"Authorization": f"Bearer {token}"}

    yield make
    for user_id in created:
        app_conn.execute("DELETE FROM app.users WHERE id = %s", (user_id,))


class Person:
    """A synthetic user who finished onboarding: auth headers and username."""

    def __init__(self, headers: dict[str, str], username: str) -> None:
        self.headers = headers
        self.username = username


@pytest.fixture
def make_person(client, new_user) -> Callable[..., Person]:
    def make(display_name: str = "Asha Rao") -> Person:
        headers = new_user()
        name = f"u{uuid.uuid4().hex[:12]}"
        created = client.post(
            "/api/v1/me/profile",
            headers=headers,
            json={
                "display_name": display_name,
                "username": name,
                "custom_university": "Example Institute of Testing",
            },
        )
        assert created.status_code == 201, created.text
        return Person(headers, name)

    return make
