import pytest
from pydantic import ValidationError

from app.core.config import Settings

URL = "postgresql+psycopg://slotsync_app:s3cret-value@127.0.0.1:54322/postgres"


def test_database_url_is_hidden_in_repr():
    settings = Settings(database_url=URL, _env_file=None)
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
        Settings(database_url=url, _env_file=None)


def test_database_url_is_required(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
