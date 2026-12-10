"""Time the availability engine on synthetic timetables (Task 028e, plan D12).

Measures the engine alone: resolving each person's regular timetable into
facts and finding common windows. It does not include loading rows from the
database, authorization, or the HTTP request, so it cannot show that a real
search meets NFR-04 (one second); milestone 13 measures that. What it can
show is whether dynamic calculation leaves most of that second for the rest.

    uv run --locked python scripts/benchmark_availability.py

Workloads, all seeded so every run uses the same timetables:

* typical: 8 people, 7 days, about 25 classes each, no filter.
* heavy: 50 people (the group member cap), 31 days, about 30 classes each,
  with a 09:00 to 21:00 filter.

Each person has a confirmed semester in Asia/Kolkata, except every fifth,
whose timetable is unconfirmed, so the explanation code runs too.
"""

import argparse
import platform
import random
import statistics
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.availability.intervals import Interval
from app.availability.regular import SemesterFacts, WeeklyClass
from app.availability.resolver import person_facts
from app.availability.search import SearchRequest, TimeFilter, find_windows

START = datetime(2027, 1, 11, 2, 30, tzinfo=UTC)  # 08:00 Monday in Asia/Kolkata


def make_week(rng: random.Random, classes: int) -> tuple[WeeklyClass, ...]:
    """Non-overlapping 50 to 110-minute classes, Monday to Saturday, 08:00 to 18:00."""
    week: list[WeeklyClass] = []
    taken: dict[int, list[tuple[int, int]]] = {}
    while len(week) < classes:
        day = rng.randint(1, 6)
        start = rng.randrange(8 * 60, 17 * 60, 5)
        end = min(start + rng.choice([50, 55, 60, 110]), 18 * 60)
        if any(s < end and start < e for s, e in taken.get(day, [])):
            continue
        taken.setdefault(day, []).append((start, end))
        week.append(WeeklyClass(uuid.uuid4(), day, start, end))
    return tuple(week)


def make_people(seed: int, people: int, classes: int) -> list[SemesterFacts]:
    rng = random.Random(seed)
    return [
        SemesterFacts(
            id=uuid.uuid4(),
            timezone="Asia/Kolkata",
            started_at=START - timedelta(days=30),
            ended_at=None,
            revision=1,
            confirmed_revision=0 if n % 5 == 4 else 1,
            classes=make_week(rng, classes),
        )
        for n in range(people)
    ]


def run_once(semesters: list[SemesterFacts], request: SearchRequest) -> int:
    facts = {s.id: person_facts([s], (), request.window) for s in semesters}
    return len(find_windows(facts, request).windows)


def measure(name: str, semesters, request: SearchRequest, repeats: int) -> None:
    run_once(semesters, request)  # warm up zone caches and imports
    times = []
    for _ in range(repeats):
        began = time.perf_counter()
        run_once(semesters, request)
        times.append((time.perf_counter() - began) * 1000)
    times.sort()
    p95 = times[min(len(times) - 1, round(0.95 * (len(times) - 1)))]
    print(
        f"{name:8} people={len(semesters):3} days={request.window.duration.days:2} "
        f"median={statistics.median(times):7.1f} ms  p95={p95:7.1f} ms  max={times[-1]:7.1f} ms"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repeats", type=int, default=30)
    args = parser.parse_args()
    print(
        f"Python {platform.python_version()} on {platform.platform()}, {platform.processor() or 'cpu'}"
    )
    typical = make_people(seed=11, people=8, classes=25)
    measure(
        "typical",
        typical,
        SearchRequest(
            Interval(START, START + timedelta(days=7)), timedelta(minutes=60)
        ),
        args.repeats,
    )
    heavy = make_people(seed=50, people=50, classes=30)
    measure(
        "heavy",
        heavy,
        SearchRequest(
            Interval(START, START + timedelta(days=31)),
            timedelta(minutes=60),
            TimeFilter("Asia/Kolkata", ((9 * 60, 21 * 60),)),
        ),
        args.repeats,
    )


if __name__ == "__main__":
    main()
