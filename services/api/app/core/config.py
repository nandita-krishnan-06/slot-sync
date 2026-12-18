from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_HOSTS = {"127.0.0.1", "localhost"}


class Settings(BaseSettings):
    """Runtime configuration, read from the environment or services/api/.env.

    The API only ever receives the least-privileged runtime database URL.
    Migration credentials live in .env.migrations and are read by Alembic alone.
    Tokens are verified with public keys. The Supabase secret key is used only
    to read and write the private profile photo bucket (Task 033 decision D1)
    and to delete a person's Auth user when they delete their account (Task
    039); without it the API runs, and photo uploads and account deletion
    answer 503.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SecretStr keeps the password out of reprs, logs and tracebacks.
    database_url: SecretStr
    # Base URL of the Supabase project, e.g. http://127.0.0.1:54321 locally.
    supabase_url: str
    # Server-side only. A new-style secret key (sb_secret_...) or the legacy
    # service_role key. Never sent to the browser.
    supabase_secret_key: SecretStr | None = None
    photo_bucket: str = "profile-photos"
    # Reading timetable images needs about 550 MB and a full CPU (Task 035b).
    # A host too small for that sets EXTRACTION_IMAGES=false: image reads
    # answer 503 extraction_unavailable and pasted text still works.
    extraction_images: bool = True
    jwt_audience: str = "authenticated"
    jwt_algorithms: list[str] = ["ES256"]

    @field_validator("database_url")
    @classmethod
    def require_psycopg_driver(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith("postgresql+psycopg://"):
            raise ValueError("DATABASE_URL must start with postgresql+psycopg://")
        return value

    @field_validator("supabase_url")
    @classmethod
    def require_https_outside_local(cls, value: str) -> str:
        parts = urlsplit(value)
        local = parts.hostname in LOCAL_HOSTS
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise ValueError("SUPABASE_URL must be an http(s) URL")
        if parts.scheme != "https" and not local:
            raise ValueError("SUPABASE_URL must use https outside local development")
        if parts.path not in ("", "/") or parts.query or parts.fragment:
            raise ValueError("SUPABASE_URL must be the project base URL with no path")
        return value.rstrip("/")

    @field_validator("jwt_algorithms")
    @classmethod
    def require_asymmetric_algorithms(cls, value: list[str]) -> list[str]:
        if not value or any(a.upper().startswith(("HS", "NONE")) for a in value):
            raise ValueError("JWT_ALGORITHMS may only list asymmetric algorithms")
        return value

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self.jwt_issuer}/.well-known/jwks.json"


class CorsSettings(BaseSettings):
    """Browser origins allowed to call the API. Needed when the app is built,
    so it has safe defaults and no secrets."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    cors_allowed_origins: list[str] = ["http://localhost:3000"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
