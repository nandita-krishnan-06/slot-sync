"""Write the API's OpenAPI schema to services/api/openapi.json.

The web app generates its TypeScript types from this file
(apps/web: npm run gen:api), so the two components share one contract
(decision 011). CI runs this with --check and fails if the committed file
is out of date.

Usage (from services/api):
  uv run --locked python scripts/export_openapi.py          write the file
  uv run --locked python scripts/export_openapi.py --check  verify only
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))

from app.main import app

OUTPUT = API_DIR / "openapi.json"


def render() -> str:
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    schema = render()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != schema:
            print("openapi.json is out of date. Run scripts/export_openapi.py.")
            return 1
        print("openapi.json is up to date.")
        return 0
    OUTPUT.write_text(schema, encoding="utf-8")
    print(f"Wrote {OUTPUT.relative_to(API_DIR)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
