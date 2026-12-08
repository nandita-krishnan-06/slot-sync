import logging

import pytest
from fastapi.testclient import TestClient

from app.db.session import get_db
from app.main import app
from tests.auth.conftest import valid_claims

UNAUTHORIZED = {"detail": "Not authenticated"}


class FakeSession:
    """Stands in for the database; these tests never reach a query."""


@pytest.fixture
def client(verifier):
    app.state.token_verifier = verifier
    app.dependency_overrides[get_db] = lambda: FakeSession()
    # No `with`: the lifespan (real engine, real JWKS) does not run.
    yield TestClient(app)
    app.dependency_overrides.clear()
    del app.state.token_verifier


def bad_requests(make_token, other_key):
    return {
        "no-header": {},
        "basic-scheme": {"Authorization": "Basic dXNlcjpwYXNz"},
        "empty-bearer": {"Authorization": "Bearer "},
        "garbage": {"Authorization": "Bearer not-a-token"},
        "wrong-key": {"Authorization": f"Bearer {make_token(key=other_key)}"},
        "expired": {"Authorization": f"Bearer {make_token(valid_claims(exp=1))}"},
        "anon-role": {
            "Authorization": f"Bearer {make_token(valid_claims(role='anon'))}"
        },
    }


def test_every_rejection_is_the_same_401(client, make_token, other_key):
    for name, headers in bad_requests(make_token, other_key).items():
        response = client.get("/api/v1/me", headers=headers)
        assert response.status_code == 401, name
        assert response.json() == UNAUTHORIZED, name
        assert response.headers["www-authenticate"] == "Bearer", name


def test_tokens_are_never_logged(client, make_token, other_key, caplog):
    caplog.set_level(logging.DEBUG)
    tokens = [make_token(key=other_key), make_token(valid_claims(exp=1))]
    for token in tokens:
        client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert caplog.records, "rejections should be logged at debug level"
    for token in tokens:
        for part in token.split("."):
            assert part not in caplog.text


def test_cookies_are_not_accepted_as_credentials(client, make_token):
    client.cookies.set("sb-127-auth-token", make_token())
    response = client.get("/api/v1/me")
    assert response.status_code == 401


def test_cors_allows_authorization_header_from_frontend(client):
    response = client.options(
        "/api/v1/me",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "authorization" in response.headers["access-control-allow-headers"].lower()
    assert "access-control-allow-credentials" not in response.headers
