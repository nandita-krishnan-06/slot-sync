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
* cold: heavy again, emptying the cache of local-time conversions before
  each run, as for the first search after the API starts.

Each person has a confirmed semester in Asia/Kolkata, except every fifth,
whose timetable is unconfirmed, so the explanation code runs too.

Milestone 12 facts (Task 029e, plan D14): everyone has two private busy
blocks a week, two cancelled classes and a two-day holiday; every fourth
person also has a week-long exam period with six exams, confirmed for every
second one of those.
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

from app.availability.exceptions import (
    BusyBlockFacts,
    Cancellation,
    ExamFacts,
    ExamPeriodFacts,
    Holiday,
)
from app.availability.intervals import Interval
from app.availability.localtime import wall_to_instant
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


Person = tuple[SemesterFacts, list[BusyBlockFacts]]


def make_exams(rng: random.Random, first: datetime, confirmed: bool) -> ExamPeriodFacts:
    start = first.date()
    exams = tuple(
        ExamFacts(uuid.uuid4(), start + timedelta(days=d), 9 * 60 + 30, 12 * 60 + 30)
        for d in rng.sample(range(7), 6)
    )
    return ExamPeriodFacts(
        uuid.uuid4(),
        start,
        0,
        start + timedelta(days=6),
        24 * 60,
        revision=1,
        confirmed_revision=1 if confirmed else 0,
        exams=exams,
    )


def make_people(seed: int, people: int, classes: int, days: int) -> list[Person]:
    rng = random.Random(seed)
    result: list[Person] = []
    for n in range(people):
        week = make_week(rng, classes)
        first_day = START.date()
        cancellations = tuple(
            Cancellation(c.id, first_day + timedelta(days=(c.weekday - 1) + 7 * w))
            for w, c in enumerate(rng.sample(week, 2))
        )
        holiday = first_day + timedelta(days=rng.randrange(days))
        exams = (
            (make_exams(rng, START + timedelta(days=days // 2), n % 8 == 0),)
            if n % 4 == 0
            else ()
        )
        semester = SemesterFacts(
            id=uuid.uuid4(),
            timezone="Asia/Kolkata",
            started_at=START - timedelta(days=30),
            ended_at=None,
            revision=1,
            confirmed_revision=0 if n % 5 == 4 else 1,
            classes=week,
            cancellations=cancellations,
            holidays=(Holiday(holiday, holiday + timedelta(days=1)),),
            exam_periods=exams,
        )
        blocks = []
        for w in range(max(1, days // 7)):
            for _ in range(2):
                begin = START + timedelta(
                    days=7 * w + rng.randrange(7), hours=rng.randrange(12)
                )
                blocks.append(BusyBlockFacts(begin, begin + timedelta(minutes=90)))
        result.append((semester, blocks))
    return result


def run_once(people: list[Person], request: SearchRequest) -> int:
    facts = {s.id: person_facts([s], blocks, request.window) for s, blocks in people}
    return len(find_windows(facts, request).windows)


def measure(
    name: str, semesters, request: SearchRequest, repeats: int, *, cold: bool = False
) -> None:
    """Time repeated searches. `cold` empties the local-time cache before each
    one, as for the first search after the API process starts."""
    run_once(semesters, request)  # warm up zone caches and imports
    times = []
    for _ in range(repeats):
        if cold:
            wall_to_instant.cache_clear()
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
    typical = make_people(seed=11, people=8, classes=25, days=7)
    measure(
        "typical",
        typical,
        SearchRequest(
            Interval(START, START + timedelta(days=7)), timedelta(minutes=60)
        ),
        args.repeats,
    )
    heavy = make_people(seed=50, people=50, classes=30, days=31)
    heavy_request = SearchRequest(
        Interval(START, START + timedelta(days=31)),
        timedelta(minutes=60),
        TimeFilter("Asia/Kolkata", ((9 * 60, 21 * 60),)),
    )
    measure("heavy", heavy, heavy_request, args.repeats)
    measure("cold", heavy, heavy_request, args.repeats, cold=True)


if __name__ == "__main__":
    main()
