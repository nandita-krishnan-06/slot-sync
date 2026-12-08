from functools import lru_cache

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from the environment or services/api/.env.

    The API only ever receives the least-privileged runtime database URL.
    Migration credentials live in .env.migrations and are read by Alembic alone.
    """

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SecretStr keeps the password out of reprs, logs and tracebacks.
    database_url: SecretStr

    @field_validator("database_url")
    @classmethod
    def require_psycopg_driver(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith("postgresql+psycopg://"):
            raise ValueError("DATABASE_URL must start with postgresql+psycopg://")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
