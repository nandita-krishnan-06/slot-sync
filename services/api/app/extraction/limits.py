"""Rate and concurrency limits for extraction (Task 027c, decision D9).

OCR is the most expensive thing the API does: about a second of CPU and
0.5 GB of memory per image. Without limits, one account could keep the
server busy for everyone. These limits live in the process's memory, which
is enough for one API instance; a shared, durable limiter belongs to the
milestone 15 hardening work.
"""

import threading
import time
import uuid
from collections import defaultdict, deque
from collections.abc import Callable

IMAGE_PER_HOUR = 10
TEXT_PER_HOUR = 30
WINDOW_SECONDS = 3600
MAX_CONCURRENT_OCR = 2
OCR_TIMEOUT_SECONDS = 15
QUEUE_WAIT_SECONDS = 5


class RateLimiter:
    """At most `limit` attempts per person in any rolling hour."""

    def __init__(
        self,
        limit: int,
        window: float = WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.limit = limit
        self.window = window
        self.clock = clock
        self._hits: dict[uuid.UUID, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def try_acquire(self, person: uuid.UUID) -> float | None:
        """Record an attempt and return None, or return the seconds to wait."""
        now = self.clock()
        with self._lock:
            hits = self._hits[person]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return hits[0] + self.window - now
            hits.append(now)
            return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


image_limiter = RateLimiter(IMAGE_PER_HOUR)
text_limiter = RateLimiter(TEXT_PER_HOUR)
ocr_slots = threading.BoundedSemaphore(MAX_CONCURRENT_OCR)
