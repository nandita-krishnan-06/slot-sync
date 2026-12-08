"""Alembic environment for SlotSync.

Alembic is the sole migration authority for the `app` schema. It connects as
slotsync_migrator using MIGRATION_DATABASE_URL, taken from the environment or
services/api/.env.migrations. The API process never reads that variable.
Supabase-owned schemas (auth, storage, public and others) are ignored.
"""

import os
from logging.config import fileConfig
from pathlib import Path

from alembic import context
from dotenv import load_dotenv
from sqlalchemy import create_engine, pool

from app.models import Base

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

APP_SCHEMA = "app"
target_metadata = Base.metadata


def migration_url() -> str:
    load_dotenv(Path(__file__).resolve().parents[1] / ".env.migrations", override=False)
    url = os.environ.get("MIGRATION_DATABASE_URL")
    if not url:
        raise RuntimeError(
            "MIGRATION_DATABASE_URL is not set. Run scripts/bootstrap_db.py --write-env "
            "or export it."
        )
    return url


def include_name(name, type_, parent_names):
    # Only reflect and compare the application schema.
    if type_ == "schema":
        return name == APP_SCHEMA
    return True


def include_object(obj, name, type_, reflected, compare_to):
    # Never emit DDL for the auth.users reference stub or any other schema.
    if type_ == "table":
        return obj.schema == APP_SCHEMA
    return True


def configure(**kwargs) -> None:
    context.configure(
        target_metadata=target_metadata,
        include_schemas=True,
        include_name=include_name,
        include_object=include_object,
        version_table_schema=APP_SCHEMA,
        compare_server_default=True,
        **kwargs,
    )


def run_migrations_offline() -> None:
    configure(
        url=migration_url(), literal_binds=True, dialect_opts={"paramstyle": "named"}
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(migration_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
