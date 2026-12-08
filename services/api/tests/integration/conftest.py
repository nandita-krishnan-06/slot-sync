"""Fixtures for tests against a real database (local Supabase in CI).

These tests are marked `integration` and are excluded from the default pytest
run. They need, from the environment or the local .env files:
  INTEGRATION_ADMIN_DATABASE_URL  admin connection (postgres role)
  DATABASE_URL                    slotsync_app connection
  MIGRATION_DATABASE_URL          slotsync_migrator connection
and a database already bootstrapped and migrated to head.
"""

import os
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from dotenv import load_dotenv

API_DIR = Path(__file__).resolve().parents[2]
load_dotenv(API_DIR / ".env", override=False)
load_dotenv(API_DIR / ".env.migrations", override=False)

LOCAL_ADMIN_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"


def libpq_url(sqlalchemy_url: str) -> str:
    return sqlalchemy_url.replace("postgresql+psycopg://", "postgresql://", 1)


def required(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        pytest.fail(f"{name} must be set for integration tests")
    return value


@pytest.fixture
def admin() -> Iterator[psycopg.Connection]:
    url = os.environ.get("INTEGRATION_ADMIN_DATABASE_URL", LOCAL_ADMIN_URL)
    with psycopg.connect(url, autocommit=True) as conn:
        yield conn


@pytest.fixture
def app_conn() -> Iterator[psycopg.Connection]:
    with psycopg.connect(libpq_url(required("DATABASE_URL")), autocommit=True) as conn:
        yield conn


@pytest.fixture
def migrator_conn() -> Iterator[psycopg.Connection]:
    url = libpq_url(required("MIGRATION_DATABASE_URL"))
    with psycopg.connect(url, autocommit=True) as conn:
        yield conn
