"""Measure timetable image reading under a memory and CPU cap (Task 035b, D3).

Free API hosts give about 512 MB and a tenth of a CPU, while decision 077
measured a peak near 500 MB on 4 vCPU. Run this inside the API image with the
host's limits to see whether extraction fits, for example:

    docker run --rm --memory=512m --memory-swap=512m --cpus=0.1 \
      -v "$PWD/tests/extraction/fixtures/images:/fixtures:ro" \
      slotsync-api python scripts/measure_extraction.py /fixtures

It loads the whole API first (as a running server would), reads every image
one at a time, then two at once (the most the API allows, decision 080), and
prints wall time per image and the process's peak memory. Prints counts and
timings only, never extracted text.
"""

import argparse
import resource
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

LIMIT_SECONDS = 15  # extraction_timeout in decision 080


def peak_mb() -> float:
    # ru_maxrss is in kilobytes on Linux.
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def cgroup_peak_mb() -> float | None:
    for path in (
        "/sys/fs/cgroup/memory.peak",
        "/sys/fs/cgroup/memory/memory.max_usage_in_bytes",
    ):
        try:
            return int(Path(path).read_text()) / 2**20
        except (OSError, ValueError):
            continue
    return None


def timed(extract, data: bytes) -> tuple[float, int]:
    started = time.perf_counter()
    proposal = extract(data)
    return time.perf_counter() - started, len(proposal.classes)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    images = sorted(
        p
        for p in args.folder.rglob("*")
        if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
    )
    if not images:
        print("no images found", file=sys.stderr)
        return 2

    import app.main  # noqa: F401  (the whole API, as a server holds it)
    from app.extraction.service import extract_image

    print(f"after loading the API: peak {peak_mb():.0f} MB")
    over = 0
    for image in images:
        seconds, count = timed(extract_image, image.read_bytes())
        over += seconds > LIMIT_SECONDS
        print(
            f"{image.relative_to(args.folder)}: {seconds:.1f} s, {count} classes, "
            f"peak so far {peak_mb():.0f} MB"
        )

    pair = [images[0].read_bytes(), images[-1].read_bytes()]
    with ThreadPoolExecutor(max_workers=2) as pool:
        started = time.perf_counter()
        list(pool.map(lambda d: timed(extract_image, d), pair))
        print(f"two at once: {time.perf_counter() - started:.1f} s")

    cgroup = cgroup_peak_mb()
    print(f"images: {len(images)}, over {LIMIT_SECONDS} s: {over}")
    print(
        f"process peak: {peak_mb():.0f} MB"
        + (f", container peak: {cgroup:.0f} MB" if cgroup else "")
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
