"""Delete photo files that no profile points to (Task 033a, decision D1).

Account deletion removes the person's app.profile_photos row with the rest
of their data (decision 052), and an upload or removal whose Storage delete
failed leaves the old file behind. This lists the bucket and deletes every
file that no row names. Files younger than --min-age-minutes are kept, so
an upload whose row is not yet committed is never swept.

Run by hand until milestone 18 adds scheduled jobs. Needs the runtime
DATABASE_URL and SUPABASE_URL / SUPABASE_SECRET_KEY (from the environment
or services/api/.env).

    uv run --locked python scripts/sweep_photos.py [--dry-run]
"""

import argparse
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

from app.core.config import get_settings
from app.db.session import make_engine, make_session_factory
from app.photos.service import sweep
from app.photos.storage import StorageUnavailable, get_storage


def main() -> int:
    parser = argparse.ArgumentParser(description="Delete unreferenced photo files.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--min-age-minutes", type=int, default=60)
    args = parser.parse_args()
    settings = get_settings()
    engine = make_engine(settings.database_url.get_secret_value())
    try:
        with make_session_factory(engine)() as db:
            checked, orphans = sweep(
                db,
                get_storage(settings),
                min_age_seconds=args.min_age_minutes * 60,
                dry_run=args.dry_run,
            )
    except StorageUnavailable as exc:
        print(f"Cannot reach the photo bucket: {exc}", file=sys.stderr)
        return 1
    finally:
        engine.dispose()
    verb = "Would delete" if args.dry_run else "Deleted"
    print(f"Checked {checked} files. {verb} {len(orphans)} with no profile.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
