"""Create or update the private profile photo bucket (Task 033a, decision D1).

The bucket is private (no public URLs), takes only WebP files of at most
256 KB (the API stores 256 x 256 WebP), and has no Storage policies, so
only the API's secret key can use it. Idempotent: run it after
`supabase start`, in CI, and once per deployed project.

Environment (or services/api/.env): SUPABASE_URL, SUPABASE_SECRET_KEY,
optionally PHOTO_BUCKET (default profile-photos).

    uv run --locked python scripts/ensure_photo_bucket.py
"""

import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

from app.core.config import get_settings
from app.photos.storage import StorageUnavailable, get_storage


def main() -> int:
    settings = get_settings()
    try:
        created = get_storage(settings).ensure_bucket()
    except StorageUnavailable as exc:
        print(f"Photo bucket not ready: {exc}", file=sys.stderr)
        return 1
    state = "Created" if created else "Updated"
    print(f"{state} private bucket {settings.photo_bucket!r}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
