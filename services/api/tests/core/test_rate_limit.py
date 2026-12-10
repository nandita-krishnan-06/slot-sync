import uuid

from app.core.rate_limit import RateLimiter


def test_rolling_window_per_person():
    now = [0.0]
    limiter = RateLimiter(2, 60, clock=lambda: now[0])
    a, b = uuid.uuid4(), uuid.uuid4()
    assert limiter.try_acquire(a) is None
    now[0] = 10
    assert limiter.try_acquire(a) is None
    assert limiter.try_acquire(a) == 50  # until the first attempt leaves
    assert limiter.try_acquire(b) is None
    now[0] = 60
    assert limiter.try_acquire(a) is None
    limiter.reset()
    assert limiter.try_acquire(a) is None
