"""Per-person attempt limits kept in the process's memory.

Enough for one API instance; a shared, durable limiter belongs to later
hardening work. Used by extraction (decision 080) and search (Task 030c).
"""

import threading
import time
import uuid
from collections import defaultdict, deque
from collections.abc import Callable


class RateLimiter:
    """At most `limit` attempts per person in any rolling `window` seconds."""

    def __init__(
        self,
        limit: int,
        window: float = 3600,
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
