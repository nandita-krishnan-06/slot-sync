"""Rate and concurrency limits for extraction (Task 027c, decision D9).

OCR is the most expensive thing the API does: about a second of CPU and
0.5 GB of memory per image. Without limits, one account could keep the
server busy for everyone. These limits live in the process's memory, which
is enough for one API instance; a shared, durable limiter belongs to the
milestone 15 hardening work.
"""

import threading

from app.core.rate_limit import RateLimiter

__all__ = [
    "RateLimiter",
    "image_limiter",
    "ocr_slots",
    "text_limiter",
    "words_limiter",
]

IMAGE_PER_HOUR = 10
TEXT_PER_HOUR = 30
# Words read in the student's browser (Task 038b): only the cheap layout
# step runs here, so more per hour than server-read images.
WORDS_PER_HOUR = 20
WINDOW_SECONDS = 3600
MAX_CONCURRENT_OCR = 2
OCR_TIMEOUT_SECONDS = 15
QUEUE_WAIT_SECONDS = 5


image_limiter = RateLimiter(IMAGE_PER_HOUR, WINDOW_SECONDS)
text_limiter = RateLimiter(TEXT_PER_HOUR, WINDOW_SECONDS)
words_limiter = RateLimiter(WORDS_PER_HOUR, WINDOW_SECONDS)
ocr_slots = threading.BoundedSemaphore(MAX_CONCURRENT_OCR)
