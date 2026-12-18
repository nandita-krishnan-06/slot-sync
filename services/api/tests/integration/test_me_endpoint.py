"""End-to-end check of token verification against real local Supabase Auth.

Needs, besides the database variables in conftest.py:
  SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY
and optionally SUPABASE_SERVICE_ROLE_KEY (legacy JWT form of the secret key).
"""

import os
import secrets
import uuid
from collections.abc import Iterator

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import app

pytestmark = pytest.mark.integration


def env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        pytest.fail(f"{name} must be set for integration tests")
    return value


def admin_headers() -> dict[str, str]:
    headers = {"apikey": env("SUPABASE_SECRET_KEY")}
    if service_role := os.environ.get("SUPABASE_SERVICE_ROLE_KEY"):
        headers = {"apikey": service_role, "Authorization": f"Bearer {service_role}"}
    return headers


@pytest.fixture
def auth_user() -> Iterator[tuple[uuid.UUID, str]]:
    """A confirmed synthetic user and a fresh access token for it."""
    base = env("SUPABASE_URL")
    email = f"me-test-{uuid.uuid4()}@example.test"
    password = secrets.token_urlsafe(18)
    created = httpx.post(
        f"{base}/auth/v1/admin/users",
        headers=admin_headers(),
        json={"email": email, "password": password, "email_confirm": True},
        timeout=10,
    )
    assert created.status_code == 200, created.text
    user_id = uuid.UUID(created.json()["id"])
    signed_in = httpx.post(
        f"{base}/auth/v1/token?grant_type=password",
        headers={"apikey": env("SUPABASE_PUBLISHABLE_KEY")},
        json={"email": email, "password": password},
        timeout=10,
    )
    assert signed_in.status_code == 200, signed_in.text
    yield user_id, signed_in.json()["access_token"]
    httpx.delete(
        f"{base}/auth/v1/admin/users/{user_id}", headers=admin_headers(), timeout=10
    )


def test_real_token_reaches_me_and_creates_one_account(admin, auth_user):
    user_id, token = auth_user
    headers = {"Authorization": f"Bearer {token}"}
    with TestClient(app) as client:  # runs the lifespan: real engine, real JWKS
        first = client.get("/api/v1/me", headers=headers)
        second = client.get("/api/v1/me", headers=headers)

    assert first.status_code == 200, first.text
    assert first.json()["id"] == str(user_id)
    assert second.json() == first.json()
    assert first.headers["cache-control"] == "no-store"
    rows = admin.execute(
        "SELECT count(*) FROM app.users WHERE id = %s", (user_id,)
    ).fetchone()
    assert rows == (1,)


def test_tampered_real_token_is_rejected(auth_user):
    _, token = auth_user
    head, body, sig = token.split(".")
    tampered = f"{head}.{body}.{sig[:-4]}AAAA"
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/me", headers={"Authorization": f"Bearer {tampered}"}
        )
    assert response.status_code == 401


def test_publishable_key_is_not_a_user_token():
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/me",
            headers={"Authorization": f"Bearer {env('SUPABASE_PUBLISHABLE_KEY')}"},
        )
    assert response.status_code == 401


def test_deleting_account_through_auth_api_deletes_app_row(admin, auth_user):
    user_id, token = auth_user
    with TestClient(app) as client:
        assert client.get(
            "/api/v1/me", headers={"Authorization": f"Bearer {token}"}
        ).is_success
    deleted = httpx.delete(
        f"{env('SUPABASE_URL')}/auth/v1/admin/users/{user_id}",
        headers=admin_headers(),
        timeout=10,
    )
    assert deleted.status_code == 200, deleted.text
    rows = admin.execute(
        "SELECT count(*) FROM app.users WHERE id = %s", (user_id,)
    ).fetchone()
    assert rows == (0,)


def test_delete_my_account_removes_the_real_auth_user(admin, auth_user):
    """Task 039: DELETE /api/v1/me with the API's own Auth admin client."""
    user_id, token = auth_user
    headers = {"Authorization": f"Bearer {token}"}
    username = f"u{uuid.uuid4().hex[:12]}"
    with TestClient(app) as client:
        created = client.post(
            "/api/v1/me/profile",
            headers=headers,
            json={
                "display_name": "Deletion Test",
                "username": username,
                "custom_university": "Example Institute of Testing",
            },
        )
        assert created.status_code == 201, created.text
        deleted = client.request(
            "DELETE", "/api/v1/me", headers=headers, json={"confirm_username": username}
        )
        assert deleted.status_code == 204, deleted.text
        # The token still verifies, but the account cannot come back.
        assert client.get("/api/v1/me", headers=headers).status_code == 401

    gone = httpx.get(
        f"{env('SUPABASE_URL')}/auth/v1/admin/users/{user_id}",
        headers=admin_headers(),
        timeout=10,
    )
    assert gone.status_code == 404, gone.text
    rows = admin.execute(
        "SELECT count(*) FROM app.users WHERE id = %s", (user_id,)
    ).fetchone()
    assert rows == (0,)
