"""POST /api/v1/accounts/lookup: "no account uses this email" at sign-in (Task 036)."""

import uuid

import jwt
import pytest

from app.accounts import lookup
from tests.auth.conftest import KID, valid_claims

pytestmark = pytest.mark.integration


@pytest.fixture(autouse=True)
def fresh_limits():
    lookup.per_address.reset()
    lookup.total.reset()
    yield
    lookup.per_address.reset()
    lookup.total.reset()


def test_lookup_finds_accounts_that_have_signed_in(client, signing_key, app_conn):
    email = f"Lookup-{uuid.uuid4().hex[:8]}@Example.test"
    user_id = str(uuid.uuid4())
    token = jwt.encode(
        valid_claims(sub=user_id, email=email),
        signing_key,
        algorithm="ES256",
        headers={"kid": KID},
    )
    url = "/api/v1/accounts/lookup"
    try:
        assert client.post(url, json={"email": email}).json() == {"exists": False}
        assert (
            client.get(
                "/api/v1/me", headers={"Authorization": f"Bearer {token}"}
            ).status_code
            == 200
        )
        # Case and surrounding spaces don't matter; no address is stored.
        assert client.post(url, json={"email": f"  {email.lower()} "}).json() == {
            "exists": True
        }
        stored = app_conn.execute(
            "SELECT email_hash FROM app.users WHERE id = %s", (user_id,)
        ).fetchone()
        assert stored == (lookup.email_hash(email),)
        assert "@" not in stored[0]
    finally:
        app_conn.execute("DELETE FROM app.users WHERE id = %s", (user_id,))


def test_lookup_validates_and_limits(client):
    url = "/api/v1/accounts/lookup"
    assert client.post(url, json={"email": "not-an-email"}).status_code == 422
    email = f"limit-{uuid.uuid4().hex[:8]}@example.test"
    for _ in range(lookup.PER_ADDRESS_PER_HOUR):
        assert client.post(url, json={"email": email}).status_code == 200
    refused = client.post(url, json={"email": email})
    assert refused.status_code == 429
    assert int(refused.headers["Retry-After"]) > 0
