"""Create or update SlotSync's database roles, schema and privileges.

Runs db/bootstrap/roles.sql as the database administrator, then sets the
passwords of slotsync_migrator and slotsync_app. Idempotent.

Environment:
  BOOTSTRAP_DATABASE_URL  admin connection (default: local Supabase postgres)
  SLOTSYNC_MIGRATOR_PASSWORD, SLOTSYNC_APP_PASSWORD
                          passwords to set; generated when --write-env is used

Usage (from services/api):
  uv run --locked python scripts/bootstrap_db.py --write-env
      First local setup: generates passwords, writes .env (runtime URL) and
      .env.migrations (migration URL). Refuses to overwrite either file.
  uv run --locked python scripts/bootstrap_db.py
      Re-apply roles.sql and passwords from the environment (CI, or after
      `supabase db reset`).
"""

from __future__ import annotations

import argparse
import os
import secrets
import sys
from pathlib import Path
from urllib.parse import quote

import psycopg
from psycopg import sql

API_DIR = Path(__file__).resolve().parents[1]
ROLES_SQL = API_DIR.parents[1] / "db" / "bootstrap" / "roles.sql"
LOCAL_ADMIN_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
LOCAL_HOST = "127.0.0.1:54322/postgres"


def role_url(role: str, password: str, host: str = LOCAL_HOST) -> str:
    return f"postgresql+psycopg://{role}:{quote(password, safe='')}@{host}"


RUNTIME_ENV = API_DIR / ".env"
MIGRATIONS_ENV = API_DIR / ".env.migrations"


def refuse_to_overwrite() -> None:
    for path in (RUNTIME_ENV, MIGRATIONS_ENV):
        if path.exists():
            sys.exit(
                f"{path.name} already exists. Remove it first or run without --write-env."
            )


def write_env_files(migrator_password: str, app_password: str) -> None:
    runtime, migrations = RUNTIME_ENV, MIGRATIONS_ENV
    runtime.write_text(
        f"DATABASE_URL={role_url('slotsync_app', app_password)}\n"
        "SUPABASE_URL=http://127.0.0.1:54321\n",
        encoding="utf-8",
    )
    migrations.write_text(
        f"MIGRATION_DATABASE_URL={role_url('slotsync_migrator', migrator_password)}\n",
        encoding="utf-8",
    )
    print(f"Wrote {runtime.name} and {migrations.name} (gitignored).")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--write-env",
        action="store_true",
        help="generate passwords and write local .env files",
    )
    args = parser.parse_args()

    if args.write_env:
        refuse_to_overwrite()
        migrator_password = secrets.token_urlsafe(32)
        app_password = secrets.token_urlsafe(32)
    else:
        try:
            migrator_password = os.environ["SLOTSYNC_MIGRATOR_PASSWORD"]
            app_password = os.environ["SLOTSYNC_APP_PASSWORD"]
        except KeyError as missing:
            sys.exit(f"Set {missing.args[0]} or use --write-env.")

    admin_url = os.environ.get("BOOTSTRAP_DATABASE_URL", LOCAL_ADMIN_URL)
    with psycopg.connect(admin_url, autocommit=True) as conn:
        conn.execute(ROLES_SQL.read_text(encoding="utf-8"))
        for role, password in (
            ("slotsync_migrator", migrator_password),
            ("slotsync_app", app_password),
        ):
            conn.execute(
                sql.SQL("ALTER ROLE {} WITH PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(password)
                )
            )
    print("Roles, schema and privileges are up to date.")

    if args.write_env:
        write_env_files(migrator_password, app_password)


if __name__ == "__main__":
    main()
