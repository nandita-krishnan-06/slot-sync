"""Rehearse a backup and restore on local Supabase (Task 035c, plan D8).

Never point this at production: it refuses any database that is not on
127.0.0.1 or localhost. The rehearsal, from the repository root:

    uv run --locked python services/api/scripts/rehearse_restore.py seed
    uv run --locked python services/api/scripts/rehearse_restore.py counts > before.json
    # back up with scripts/backup.ps1 (or the same supabase db dump commands)
    supabase db reset          # wipes the local database
    # restore with the psql command in docs/reference/deploy.md
    uv run --locked python services/api/scripts/rehearse_restore.py counts > after.json
    # before.json and after.json must be identical

`seed` creates 12 synthetic students through the API, with timetables,
private busy blocks, holidays, friendships and a group (the search
benchmark's seeder), plus one Supabase Auth account, and leaves them in place.
`counts` prints the number of rows in every table of the app schema and in
auth.users, as JSON.
"""

import argparse
import json
import os
import random
import sys
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import httpx
import psycopg
from cryptography.hazmat.primitives.asymmetric import ec
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from jwt import PyJWK

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))
load_dotenv(API_DIR / ".env", override=False)

from app.auth.jwt import TokenVerifier
from app.main import app
from scripts.benchmark_search import Seeder, next_monday
from tests.auth.conftest import AUDIENCE, ISSUER, KID, make_jwk

LOCAL = {"127.0.0.1", "localhost"}
PEOPLE = 12


def local_dsn() -> str:
    dsn = os.environ["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")
    if urlsplit(dsn).hostname not in LOCAL:
        sys.exit("Refusing: DATABASE_URL is not local Supabase.")
    return dsn


def seed() -> None:
    local_dsn()
    key = ec.generate_private_key(ec.SECP256R1())
    public = PyJWK(make_jwk(key, KID))
    rng = random.Random(35)
    first = next_monday()
    with TestClient(app) as client:
        app.state.token_verifier = TokenVerifier(
            issuer=ISSUER,
            audience=AUDIENCE,
            algorithms=["ES256"],
            key_resolver=lambda kid: public,
        )
        seeder = Seeder(client, key)
        people = [seeder.person(n, rng, first, 14) for n in range(PEOPLE)]
        for friend in people[1:5]:
            seeder.befriend(people[0], friend)
        seeder.group(people[0], people[1:])

    secret = os.environ.get("SUPABASE_SECRET_KEY")
    url = os.environ.get("SUPABASE_URL", "")
    if secret and urlsplit(url).hostname in LOCAL:
        response = httpx.post(
            f"{url}/auth/v1/admin/users",
            headers={"apikey": secret, "Authorization": f"Bearer {secret}"},
            json={
                "email": f"rehearsal-{uuid.uuid4().hex[:8]}@example.com",
                "password": uuid.uuid4().hex,
                "email_confirm": True,
            },
        )
        response.raise_for_status()
    print(f"Seeded {PEOPLE} students" + (" and one Auth account." if secret else "."))


def counts() -> None:
    with psycopg.connect(local_dsn()) as conn:
        tables = [
            row[0]
            for row in conn.execute(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'app' AND table_type = 'BASE TABLE' "
                "ORDER BY table_name"
            )
        ]
        result = {
            f"app.{table}": conn.execute(
                f'SELECT count(*) FROM app."{table}"'
            ).fetchone()[0]
            for table in tables
        }
    admin = os.environ.get("REHEARSAL_ADMIN_DATABASE_URL")
    if admin:
        if urlsplit(admin).hostname not in LOCAL:
            sys.exit("Refusing: REHEARSAL_ADMIN_DATABASE_URL is not local.")
        with psycopg.connect(admin) as conn:
            result["auth.users"] = conn.execute(
                "SELECT count(*) FROM auth.users"
            ).fetchone()[0]
    print(json.dumps(result, indent=2, sort_keys=True))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("command", choices=["seed", "counts"])
    args = parser.parse_args()
    seed() if args.command == "seed" else counts()


if __name__ == "__main__":
    main()
