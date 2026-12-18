"""The Auth admin client used by account deletion (Task 039)."""

import uuid

import httpx
import pytest

from app.accounts.auth_admin import AuthAdmin, AuthAdminUnavailable

USER = uuid.UUID("11111111-2222-3333-4444-555555555555")


def admin_with(handler, key: str = "sb_secret_abc") -> tuple[AuthAdmin, list]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    return AuthAdmin("http://127.0.0.1:54321/", key, httpx.MockTransport(record)), seen


def test_deletes_the_user_with_the_secret_key():
    admin, seen = admin_with(lambda r: httpx.Response(200, json={}))
    admin.delete_user(USER)
    (request,) = seen
    assert request.method == "DELETE"
    assert str(request.url) == f"http://127.0.0.1:54321/auth/v1/admin/users/{USER}"
    assert request.headers["apikey"] == "sb_secret_abc"
    assert "authorization" not in request.headers


def test_a_legacy_service_role_key_is_also_a_bearer_token():
    admin, seen = admin_with(lambda r: httpx.Response(200), key="eyJlegacy")
    admin.delete_user(USER)
    assert seen[0].headers["authorization"] == "Bearer eyJlegacy"


def test_an_already_deleted_user_counts_as_done():
    admin, _ = admin_with(lambda r: httpx.Response(404, json={"msg": "not found"}))
    admin.delete_user(USER)


@pytest.mark.parametrize("status", [401, 403, 500, 503])
def test_other_failures_raise_without_the_key(status):
    admin, _ = admin_with(lambda r: httpx.Response(status))
    with pytest.raises(AuthAdminUnavailable) as raised:
        admin.delete_user(USER)
    assert "sb_secret" not in str(raised.value)
    assert str(status) in str(raised.value)


def test_network_errors_raise():
    def boom(request):
        raise httpx.ConnectError("refused")

    admin, _ = admin_with(boom)
    with pytest.raises(AuthAdminUnavailable):
        admin.delete_user(USER)
