"""Time real search requests (Task 030c, plan decision D14; NFR-04).

Unlike scripts/benchmark_availability.py, which times the engine alone, this
times POST /api/v1/availability/search end to end inside one process:
token verification, the access checks, the snapshot transaction, loading
every fact from PostgreSQL, the engine and JSON encoding. It leaves out
only the network between browser, web server and API.

It needs the local database used by the integration tests (bootstrapped and
migrated, with .env and .env.migrations written), seeds synthetic students
through the API, times the searches, then deletes everyone it created.

    uv run --locked python scripts/benchmark_search.py [--repeats 30]

Workloads, seeded so every run builds the same timetables:

* typical: the requester and 7 friends (8 people), next week's 7 days,
  no filter.
* heavy: the requester and a group of 49 (50 people, the group cap),
  31 days from next Monday, with a 09:00 to 21:00 filter.
* find: what the Find page sends since Task 037b: the typical 8 people over
  62 days (the longest range) with lanes for the first day.
* heavy_62: heavy over 62 days, with lanes for the first day.

Every person has a semester in Asia/Kolkata with about 25 classes (every
fifth unconfirmed), two private busy blocks a week and a two-day holiday;
every fourth person has a week-long exam period with six exams, confirmed
for every second one of those. NFR-04 counts as met only if the typical
95th percentile is under one second (plan D14).
"""

import argparse
import os
import platform
import random
import statistics
import sys
import time
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import jwt
import psycopg
from cryptography.hazmat.primitives.asymmetric import ec
from dotenv import load_dotenv
from fastapi.testclient import TestClient
from jwt import PyJWK

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))
load_dotenv(API_DIR / ".env", override=False)

from app.auth.jwt import TokenVerifier
from app.discovery import router as discovery_router
from app.main import app
from scripts.benchmark_availability import make_week
from tests.auth.conftest import AUDIENCE, ISSUER, KID, make_jwk, valid_claims

KOLKATA = ZoneInfo("Asia/Kolkata")
SEMESTERS = "/api/v1/me/semesters"


def next_monday() -> date:
    today = datetime.now(KOLKATA).date()
    return today + timedelta(days=7 - today.weekday())


class Seeder:
    def __init__(self, client: TestClient, key: ec.EllipticCurvePrivateKey):
        self.client, self.key = client, key
        self.created: list[str] = []

    def call(self, method: str, path: str, headers: dict, **kwargs) -> dict:
        response = self.client.request(method, path, headers=headers, **kwargs)
        if response.status_code >= 300:
            raise RuntimeError(
                f"{method} {path}: {response.status_code} {response.text}"
            )
        return response.json() if response.content else {}

    def person(self, n: int, rng: random.Random, first: date, days: int) -> dict:
        user_id = str(uuid.uuid4())
        self.created.append(user_id)
        token = jwt.encode(
            valid_claims(sub=user_id), self.key, algorithm="ES256", headers={"kid": KID}
        )
        headers = {"Authorization": f"Bearer {token}"}
        username = f"bench{uuid.uuid4().hex[:12]}"
        self.call(
            "POST",
            "/api/v1/me/profile",
            headers,
            json={
                "display_name": f"Bench {n}",
                "username": username,
                "custom_university": "Example Institute of Testing",
            },
        )
        semester = self.call("POST", SEMESTERS, headers, json={"year": 1, "term": 1})[
            "semester"
        ]
        sid = semester["id"]

        def hhmm(minute: int) -> str:
            return f"{minute // 60:02d}:{minute % 60:02d}"

        week = make_week(rng, 25)
        self.call(
            "PUT",
            f"{SEMESTERS}/{sid}/classes",
            headers,
            json={
                "base_version": semester["version"],
                "confirm": n % 5 != 4,
                "classes": [
                    {
                        "weekday": c.weekday,
                        "start": hhmm(c.start_minute),
                        "end": hhmm(c.end_minute),
                        "subject": "Course",
                    }
                    for c in week
                ],
            },
        )
        for offset in range(0, days, 7):
            for day in rng.sample(range(7), 2):
                when = first + timedelta(days=offset + day)
                start = rng.randrange(8 * 60, 20 * 60, 15)
                self.call(
                    "POST",
                    "/api/v1/me/busy-blocks",
                    headers,
                    json={
                        "start_date": str(when),
                        "start": hhmm(start),
                        "end_date": str(when),
                        "end": hhmm(start + 90),
                        "label": "Private",
                    },
                )
        holiday = first + timedelta(days=rng.randrange(days - 1))
        self.call(
            "POST",
            f"{SEMESTERS}/{sid}/holidays",
            headers,
            json={"first_day": str(holiday), "last_day": str(holiday + timedelta(1))},
        )
        if n % 4 == 3:
            start = first + timedelta(days=rng.randrange(max(1, days - 7)))
            period = self.call(
                "POST",
                f"{SEMESTERS}/{sid}/exam-periods",
                headers,
                json={
                    "start_date": str(start),
                    "start": "00:00",
                    "end_date": str(start + timedelta(days=6)),
                    "end": "24:00",
                },
            )["period"]
            self.call(
                "PUT",
                f"{SEMESTERS}/{sid}/exam-periods/{period['id']}/exams",
                headers,
                json={
                    "base_version": period["version"],
                    "confirm": n % 8 == 7,
                    "exams": [
                        {
                            "date": str(start + timedelta(days=d)),
                            "start": "09:30",
                            "end": "12:30",
                            "subject": "Exam",
                        }
                        for d in rng.sample(range(7), 6)
                    ],
                },
            )
        return {"headers": headers, "username": username}

    def befriend(self, a: dict, b: dict) -> None:
        self.call(
            "POST",
            "/api/v1/friend-requests",
            a["headers"],
            json={"username": b["username"]},
        )
        self.call(
            "POST", f"/api/v1/friend-requests/{a['username']}/accept", b["headers"]
        )

    def group(self, owner: dict, members: list[dict]) -> None:
        group_id = self.call(
            "POST", "/api/v1/groups", owner["headers"], json={"name": "Benchmark"}
        )["id"]
        token = self.call(
            "GET", f"/api/v1/groups/{group_id}/invites", owner["headers"]
        )[0]["token"]
        for member in members:
            self.call(
                "POST",
                "/api/v1/invites/accept",
                member["headers"],
                json={"token": token},
            )

    def cleanup(self) -> None:
        dsn = os.environ["DATABASE_URL"].replace(
            "postgresql+psycopg://", "postgresql://"
        )
        with psycopg.connect(dsn, autocommit=True) as conn:
            for user_id in self.created:
                conn.execute("DELETE FROM app.users WHERE id = %s", (user_id,))


def timed(client: TestClient, requester: dict, body: dict, repeats: int) -> list[float]:
    for _ in range(3):  # warm the pool, caches and code paths
        response = client.post(
            "/api/v1/availability/search", headers=requester["headers"], json=body
        )
        assert response.status_code == 200, response.text
    samples = []
    for _ in range(repeats):
        discovery_router.search_limiter.reset()
        started = time.perf_counter()
        response = client.post(
            "/api/v1/availability/search", headers=requester["headers"], json=body
        )
        samples.append((time.perf_counter() - started) * 1000)
        assert response.status_code == 200, response.text
    return samples


def report(name: str, samples: list[float]) -> None:
    ordered = sorted(samples)
    p95 = ordered[max(0, round(0.95 * len(ordered)) - 1)]
    print(
        f"{name:8} median {statistics.median(ordered):7.1f} ms   "
        f"95th percentile {p95:7.1f} ms   max {ordered[-1]:7.1f} ms   n={len(ordered)}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--repeats", type=int, default=30)
    args = parser.parse_args()

    key = ec.generate_private_key(ec.SECP256R1())
    public = PyJWK(make_jwk(key, KID))
    rng = random.Random(30)
    first = next_monday()
    print(f"Python {platform.python_version()} on {platform.platform()}")
    with TestClient(app) as client:
        app.state.token_verifier = TokenVerifier(
            issuer=ISSUER,
            audience=AUDIENCE,
            algorithms=["ES256"],
            key_resolver=lambda kid: public,
        )
        seeder = Seeder(client, key)
        try:
            started = time.perf_counter()
            people = [seeder.person(n, rng, first, 62) for n in range(50)]
            requester, others = people[0], people[1:]
            for friend in others[:7]:
                seeder.befriend(requester, friend)
            seeder.group(requester, others)
            print(f"Seeded 50 people in {time.perf_counter() - started:.0f} s")

            typical = {
                "people": [p["username"] for p in others[:7]],
                "preset": "custom",
                "start_date": str(first),
                "end_date": str(first + timedelta(days=6)),
                "timezone": "Asia/Kolkata",
                "minimum_minutes": 60,
            }
            heavy = {
                **typical,
                "people": [p["username"] for p in others],
                "end_date": str(first + timedelta(days=30)),
                "time_filter": [{"start": "09:00", "end": "21:00"}],
            }
            lanes = {
                "end_date": str(first + timedelta(days=61)),
                "lanes_day": str(first),
            }
            find = {**typical, **lanes}
            heavy_62 = {**heavy, **lanes}
            report("typical", timed(client, requester, typical, args.repeats))
            report("heavy", timed(client, requester, heavy, args.repeats))
            report("find", timed(client, requester, find, args.repeats))
            report("heavy_62", timed(client, requester, heavy_62, args.repeats))
        finally:
            seeder.cleanup()


if __name__ == "__main__":
    main()
