"""Profile and university endpoints against the real database (Task 022b).

Tokens are signed with a throwaway key and verified by a test TokenVerifier,
so these tests need the database but not Supabase Auth. The real-token path
is covered by test_me_endpoint.py.
"""

import threading
import uuid
from collections.abc import Callable, Iterator

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jwt import PyJWK

from app.auth.jwt import TokenVerifier
from app.main import app
from tests.auth.conftest import AUDIENCE, ISSUER, KID, make_jwk, valid_claims

pytestmark = pytest.mark.integration

IIT_BOMBAY = "Indian Institute of Technology Bombay"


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


@pytest.fixture
def university(client, new_user) -> dict:
    found = client.get(
        "/api/v1/universities", params={"q": "technology bombay"}, headers=new_user()
    ).json()
    return next(u for u in found if u["name"] == IIT_BOMBAY)


def username() -> str:
    return f"u{uuid.uuid4().hex[:12]}"


def profile_body(**fields) -> dict:
    return {
        "display_name": "Asha Rao",
        "username": username(),
        "custom_university": "Example Institute of Testing",
    } | fields


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/v1/me"),
        ("POST", "/api/v1/me/profile"),
        ("PATCH", "/api/v1/me/profile"),
        ("GET", "/api/v1/universities"),
    ],
)
def test_every_endpoint_requires_a_token(client, method, path):
    response = client.request(method, path, json={})
    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}


def test_me_has_no_profile_before_onboarding(client, new_user):
    response = client.get("/api/v1/me", headers=new_user())
    assert response.status_code == 200
    assert response.json()["profile"] is None


def test_create_then_read_the_same_profile(client, new_user, university):
    headers = new_user()
    name = username()
    created = client.post(
        "/api/v1/me/profile",
        headers=headers,
        json=profile_body(
            username=name.upper(),
            custom_university=None,
            university_id=university["id"],
            degree="B.Tech",
            graduation_year=2027,
        ),
    )
    assert created.status_code == 201, created.text
    assert created.headers["cache-control"] == "no-store"
    profile = created.json()
    assert profile["username"] == name  # stored lowercased
    assert profile["university"] == {"id": university["id"], "name": IIT_BOMBAY}
    assert profile["graduation_year"] == 2027

    me = client.get("/api/v1/me", headers=headers).json()
    assert me["profile"] == profile


def test_custom_university_is_returned_by_name(client, new_user):
    created = client.post("/api/v1/me/profile", headers=new_user(), json=profile_body())
    assert created.json()["university"] == {
        "id": None,
        "name": "Example Institute of Testing",
    }


def test_second_create_is_refused(client, new_user):
    headers = new_user()
    assert client.post("/api/v1/me/profile", headers=headers, json=profile_body())
    again = client.post("/api/v1/me/profile", headers=headers, json=profile_body())
    assert again.status_code == 409
    assert again.json() == {"detail": {"code": "profile_exists"}}


def test_taken_username_is_refused_in_any_case(client, new_user):
    name = username()
    first = client.post(
        "/api/v1/me/profile", headers=new_user(), json=profile_body(username=name)
    )
    assert first.status_code == 201
    second = client.post(
        "/api/v1/me/profile",
        headers=new_user(),
        json=profile_body(username=name.upper()),
    )
    assert second.status_code == 409
    assert second.json() == {"detail": {"code": "username_taken", "field": "username"}}


def test_simultaneous_requests_for_one_username_have_one_winner(client, new_user):
    name = username()
    headers = [new_user(), new_user()]
    barrier = threading.Barrier(2)
    statuses: list[int] = []

    def submit(h: dict[str, str]) -> None:
        barrier.wait()
        response = client.post(
            "/api/v1/me/profile", headers=h, json=profile_body(username=name)
        )
        statuses.append(response.status_code)

    threads = [threading.Thread(target=submit, args=(h,)) for h in headers]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(statuses) == [201, 409]


def test_unknown_university_is_refused(client, new_user):
    response = client.post(
        "/api/v1/me/profile",
        headers=new_user(),
        json=profile_body(custom_university=None, university_id=str(uuid.uuid4())),
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "unknown_university"


@pytest.mark.parametrize(
    "fields",
    [
        {"username": "admin"},
        {"username": "x"},
        {"display_name": ""},
        {"custom_university": None},
        {"graduation_year": 1990},
        {"user_id": str(uuid.uuid4())},  # cannot choose whose profile it is
    ],
)
def test_invalid_create_is_refused(client, new_user, fields):
    headers = new_user()
    response = client.post(
        "/api/v1/me/profile", headers=headers, json=profile_body(**fields)
    )
    assert response.status_code == 422
    assert client.get("/api/v1/me", headers=headers).json()["profile"] is None


def test_patch_before_onboarding_is_refused(client, new_user):
    response = client.patch(
        "/api/v1/me/profile", headers=new_user(), json={"degree": "B.Sc"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "profile_required"}}


def test_patch_changes_only_the_callers_profile(client, new_user, university):
    mine, theirs = new_user(), new_user()
    client.post("/api/v1/me/profile", headers=mine, json=profile_body())
    other = client.post(
        "/api/v1/me/profile", headers=theirs, json=profile_body(degree="B.A")
    ).json()

    updated = client.patch(
        "/api/v1/me/profile",
        headers=mine,
        json={
            "display_name": "Asha R",
            "degree": "M.Tech",
            "university_id": university["id"],
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["display_name"] == "Asha R"
    assert body["degree"] == "M.Tech"
    assert body["university"]["id"] == university["id"]  # custom entry cleared
    assert body["updated_at"] > body["created_at"]
    assert client.get("/api/v1/me", headers=theirs).json()["profile"] == other


def test_patch_can_clear_optional_fields(client, new_user):
    headers = new_user()
    client.post(
        "/api/v1/me/profile",
        headers=headers,
        json=profile_body(degree="B.Tech", graduation_year=2027),
    )
    body = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"degree": None, "graduation_year": None},
    ).json()
    assert body["degree"] is None and body["graduation_year"] is None


def test_username_cannot_be_changed(client, new_user):
    headers = new_user()
    original = client.post(
        "/api/v1/me/profile", headers=headers, json=profile_body()
    ).json()
    response = client.patch(
        "/api/v1/me/profile", headers=headers, json={"username": username()}
    )
    assert response.status_code == 422
    assert client.get("/api/v1/me", headers=headers).json()["profile"] == original


def test_university_search(client, new_user):
    headers = new_user()
    results = client.get(
        "/api/v1/universities", params={"q": "  DELHI "}, headers=headers
    ).json()
    names = [u["name"] for u in results]
    assert names and all("delhi" in n.lower() for n in names)
    assert len(names) <= 10
    # Prefix matches come first.
    assert names[0].lower().startswith("delhi")

    assert (
        client.get("/api/v1/universities", params={"q": "%"}, headers=headers).json()
        == []
    )  # LIKE wildcards are matched literally
    assert (
        len(
            client.get(
                "/api/v1/universities", params={"limit": 20}, headers=headers
            ).json()
        )
        == 20
    )
    assert (
        client.get(
            "/api/v1/universities", params={"limit": 21}, headers=headers
        ).status_code
        == 422
    )


def test_require_profile_refuses_users_without_one(client, new_user):
    from fastapi import HTTPException

    from app.auth.jwt import AuthenticatedUser
    from app.profiles.dependencies import require_profile

    headers = new_user()
    client.get("/api/v1/me", headers=headers)  # account exists, no profile yet
    token = headers["Authorization"].removeprefix("Bearer ")
    user: AuthenticatedUser = app.state.token_verifier.verify(token)
    with app.state.session_factory() as db:
        with pytest.raises(HTTPException) as refused:
            require_profile(user, db)
        assert refused.value.status_code == 403
        assert refused.value.detail == {"code": "profile_required"}

    client.post("/api/v1/me/profile", headers=headers, json=profile_body())
    with app.state.session_factory() as db:
        assert require_profile(user, db).user_id == user.id
