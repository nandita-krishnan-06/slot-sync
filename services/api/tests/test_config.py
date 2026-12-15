import pytest
from pydantic import ValidationError

from app.core.config import Settings

URL = "postgresql+psycopg://slotsync_app:s3cret-value@127.0.0.1:54322/postgres"
SUPABASE = "http://127.0.0.1:54321"


def test_database_url_is_hidden_in_repr():
    settings = Settings(database_url=URL, supabase_url=SUPABASE, _env_file=None)
    assert "s3cret-value" not in repr(settings)
    assert settings.database_url.get_secret_value() == URL


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://slotsync_app:x@127.0.0.1/postgres",
        "sqlite:///local.db",
    ],
)
def test_database_url_requires_psycopg_driver(url):
    with pytest.raises(ValidationError):
        Settings(database_url=url, supabase_url=SUPABASE, _env_file=None)


def test_database_url_is_required(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings(supabase_url=SUPABASE, _env_file=None)


def test_issuer_and_jwks_url_derive_from_supabase_url():
    settings = Settings(database_url=URL, supabase_url=SUPABASE + "/", _env_file=None)
    assert settings.jwt_issuer == "http://127.0.0.1:54321/auth/v1"
    assert settings.jwks_url == "http://127.0.0.1:54321/auth/v1/.well-known/jwks.json"


@pytest.mark.parametrize(
    "url",
    [
        "http://project.supabase.co",  # plain http outside local development
        "ftp://127.0.0.1",
        "https://project.supabase.co/auth/v1",  # must be the base URL
        "not a url",
    ],
)
def test_supabase_url_is_validated(url):
    with pytest.raises(ValidationError):
        Settings(database_url=URL, supabase_url=url, _env_file=None)


@pytest.mark.parametrize("algorithms", [["HS256"], ["ES256", "HS256"], ["none"], []])
def test_symmetric_or_empty_algorithms_are_rejected(algorithms):
    with pytest.raises(ValidationError):
        Settings(
            database_url=URL,
            supabase_url=SUPABASE,
            jwt_algorithms=algorithms,
            _env_file=None,
        )


def test_image_reading_is_on_unless_switched_off(monkeypatch):
    monkeypatch.delenv("EXTRACTION_IMAGES", raising=False)
    on = Settings(database_url=URL, supabase_url=SUPABASE, _env_file=None)
    assert on.extraction_images is True
    monkeypatch.setenv("EXTRACTION_IMAGES", "false")
    off = Settings(database_url=URL, supabase_url=SUPABASE, _env_file=None)
    assert off.extraction_images is False
