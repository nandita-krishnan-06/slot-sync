"""Time real Free Right Now requests (Task 031c, plan decision D10).

Times GET /api/v1/availability/now end to end inside one process, like
scripts/benchmark_search.py: token verification, the friendship and access
checks, the snapshot transaction, loading every friend's facts for the
7-day look-ahead, the engine and JSON encoding. It leaves out only the
network between browser, web server and API.

It needs the local database used by the integration tests (bootstrapped and
migrated, with .env and .env.migrations written), seeds synthetic students
through the API with the same timetables as the search benchmark, times
the requests, then deletes everyone it created.

    uv run --locked python scripts/benchmark_now.py [--repeats 30]

The API clock is pinned to 10:00 next Monday in Asia/Kolkata, so the busy
blocks, holidays and exam periods seeded from that Monday fall inside the
look-ahead. Workloads:

* typical: a requester with 25 friends.
* heavy: a requester with 200 friends. There is no friend cap, so this is
  the largest circle the plan measures; the target is a 95th percentile
  under 300 ms (plan D10).
"""

import argparse
import platform
import random
import sys
import time
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jwt import PyJWK

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

from app.auth.jwt import TokenVerifier
from app.discovery import router as discovery_router
from app.discovery import service
from app.main import app
from scripts.benchmark_search import Seeder, next_monday, report
from tests.auth.conftest import AUDIENCE, ISSUER, KID, make_jwk

KOLKATA = ZoneInfo("Asia/Kolkata")
NOW = "/api/v1/availability/now"


def timed(client: TestClient, requester: dict, repeats: int) -> tuple[list[float], int]:
    for _ in range(3):  # warm the pool, caches and code paths
        response = client.get(NOW, headers=requester["headers"])
        assert response.status_code == 200, response.text
    samples = []
    for _ in range(repeats):
        discovery_router.now_limiter.reset()
        started = time.perf_counter()
        response = client.get(NOW, headers=requester["headers"])
        samples.append((time.perf_counter() - started) * 1000)
        assert response.status_code == 200, response.text
    return samples, len(response.json()["free"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--repeats", type=int, default=30)
    args = parser.parse_args()

    key = ec.generate_private_key(ec.SECP256R1())
    public = PyJWK(make_jwk(key, KID))
    rng = random.Random(31)
    first = next_monday()
    moment = datetime(first.year, first.month, first.day, 10, tzinfo=KOLKATA)
    print(f"Python {platform.python_version()} on {platform.platform()}")
    with TestClient(app) as client:
        app.state.token_verifier = TokenVerifier(
            issuer=ISSUER,
            audience=AUDIENCE,
            algorithms=["ES256"],
            key_resolver=lambda kid: public,
        )
        app.dependency_overrides[service.now_utc] = lambda: moment
        seeder = Seeder(client, key)
        try:
            started = time.perf_counter()
            small, large = (
                seeder.person(0, rng, first, 7),
                seeder.person(1, rng, first, 7),
            )
            friends = [seeder.person(n, rng, first, 7) for n in range(2, 202)]
            for friend in friends[:25]:
                seeder.befriend(small, friend)
            for friend in friends:
                seeder.befriend(large, friend)
            print(f"Seeded 202 people in {time.perf_counter() - started:.0f} s")

            for name, requester in (("typical", small), ("heavy", large)):
                samples, free = timed(client, requester, args.repeats)
                report(name, samples)
                print(f"         {free} friends free at the pinned time")
        finally:
            app.dependency_overrides.pop(service.now_utc, None)
            seeder.cleanup()


if __name__ == "__main__":
    main()
