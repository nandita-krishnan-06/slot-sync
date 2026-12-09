"""The in-process extraction rate limiter (Task 027c, decision D9)."""

import uuid

from app.extraction.limits import RateLimiter


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_allows_up_to_the_limit_then_says_how_long_to_wait():
    clock = FakeClock()
    limiter = RateLimiter(3, window=3600, clock=clock)
    person = uuid.uuid4()
    for _ in range(3):
        assert limiter.try_acquire(person) is None
        clock.now += 10
    assert limiter.try_acquire(person) == 3600 - 30


def test_the_window_rolls():
    clock = FakeClock()
    limiter = RateLimiter(2, window=60, clock=clock)
    person = uuid.uuid4()
    assert limiter.try_acquire(person) is None
    clock.now += 30
    assert limiter.try_acquire(person) is None
    assert limiter.try_acquire(person) is not None
    clock.now += 30  # the first attempt is now an hour (window) old
    assert limiter.try_acquire(person) is None
    assert limiter.try_acquire(person) is not None


def test_refused_attempts_do_not_extend_the_wait():
    clock = FakeClock()
    limiter = RateLimiter(1, window=60, clock=clock)
    person = uuid.uuid4()
    assert limiter.try_acquire(person) is None
    for _ in range(5):
        clock.now += 10
        limiter.try_acquire(person)
    clock.now += 10
    assert limiter.try_acquire(person) is None


def test_people_are_counted_separately():
    limiter = RateLimiter(1, clock=FakeClock())
    first, second = uuid.uuid4(), uuid.uuid4()
    assert limiter.try_acquire(first) is None
    assert limiter.try_acquire(first) is not None
    assert limiter.try_acquire(second) is None


def test_reset_forgets_everyone():
    limiter = RateLimiter(1, clock=FakeClock())
    person = uuid.uuid4()
    limiter.try_acquire(person)
    limiter.reset()
    assert limiter.try_acquire(person) is None
