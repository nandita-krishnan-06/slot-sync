"""Deletes Supabase Auth users for account deletion (Task 039 plan D1).

Only the API holds the secret key (decision 106), so only the API can delete
an Auth user. Deleting it also removes the person's sessions, refresh tokens
and Google identity, and decision 052's trigger on auth.users removes their
application data in the same database transaction.
"""

import uuid

import httpx

from app.core.config import get_settings

TIMEOUT = httpx.Timeout(15.0)


class AuthAdminUnavailable(RuntimeError):
    """Auth is not configured or did not answer as expected. The message
    never contains a key."""


class AuthAdmin:
    def __init__(
        self,
        base_url: str,
        secret_key: str,
        transport: httpx.BaseTransport | None = None,
    ):
        headers = {"apikey": secret_key}
        if secret_key.startswith("eyJ"):  # a legacy service_role JWT
            headers["Authorization"] = f"Bearer {secret_key}"
        self._client = httpx.Client(
            base_url=f"{base_url.rstrip('/')}/auth/v1",
            headers=headers,
            timeout=TIMEOUT,
            transport=transport,
        )

    def delete_user(self, user_id: uuid.UUID) -> None:
        """Delete the Auth user. An already deleted user counts as done."""
        try:
            response = self._client.delete(f"/admin/users/{user_id}")
        except httpx.HTTPError as exc:
            raise AuthAdminUnavailable(
                f"auth delete failed: {type(exc).__name__}"
            ) from None
        if response.is_success or response.status_code == 404:
            return
        raise AuthAdminUnavailable(f"auth delete failed with {response.status_code}")

    def close(self) -> None:
        self._client.close()


def get_auth_admin() -> AuthAdmin:
    """FastAPI dependency. Tests override it to avoid a real Auth server."""
    settings = get_settings()
    if settings.supabase_secret_key is None:
        raise AuthAdminUnavailable("SUPABASE_SECRET_KEY is not set")
    return AuthAdmin(
        settings.supabase_url, settings.supabase_secret_key.get_secret_value()
    )
