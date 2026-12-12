"""No-fakes audit for the integrated MVP (Task 033e, plan decision D9).

Milestone 16 requires every major workflow to run on real accounts and
persisted data, with no mock authentication, fabricated availability or
synthetic relationships presented as real. This script checks the
production code (not the tests) for the ways that could creep in:

1. Words that mark stand-in code: mock, fake, faker, dummy, lorem, stub.
2. Imports of test code or test libraries from production code.
3. Branches that behave differently under test (NODE_ENV === "test",
   E2E flags) or a FastAPI dependency override outside the tests.
4. Data written by migrations: only the universities reference list may be
   seeded, and rows may otherwise be inserted only by database functions
   (triggers) that run on real user actions.

It needs nothing but Python's standard library and runs in CI's api job.

    python3 scripts/ci/audit_no_fakes.py
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

PRODUCTION = [
    ROOT / "apps/web/app",
    ROOT / "apps/web/lib",
    ROOT / "apps/web/components",
    ROOT / "apps/web/proxy.ts",
    ROOT / "services/api/app",
]
MIGRATIONS = ROOT / "services/api/migrations/versions"

STAND_IN = re.compile(r"\b(mock\w*|fake\w*|dummy|lorem|stub\w*)\b", re.IGNORECASE)
TEST_IMPORTS = re.compile(
    r"""(^\s*(from|import)\s+tests?\b"""
    r"""|from\s+["'](vitest|@playwright/test|@testing-library/[^"']+|msw[^"']*)["']"""
    r"""|from\s+["'][^"']*/e2e/[^"']*["'])""",
    re.MULTILINE,
)
TEST_BRANCHES = re.compile(
    r"""(NODE_ENV\s*[!=]==?\s*["']test["']|process\.env\.\w*E2E\w*"""
    r"""|dependency_overrides)"""
)
INSERTS = re.compile(r"\binsert\s+into\s+([a-z_.]+)", re.IGNORECASE)
BULK = re.compile(r"op\.bulk_insert\(\s*([A-Za-z_][\w.]*)", re.MULTILINE)
SEEDABLE = {"universities", "app.universities"}


def is_test(path: Path) -> bool:
    name = path.name
    return (
        ".test." in name
        or name.startswith("test_")
        or name.endswith("_test.py")
        or "tests" in path.parts
        or "e2e" in path.parts
    )


def production_files() -> list[Path]:
    files: list[Path] = []
    for base in PRODUCTION:
        candidates = [base] if base.is_file() else base.rglob("*")
        for path in candidates:
            if (
                path.suffix in {".py", ".ts", ".tsx"}
                and not is_test(path)
                and "api-types" not in path.name
            ):
                files.append(path)
    return sorted(files)


def check_code(files: list[Path]) -> list[str]:
    problems: list[str] = []
    for path in files:
        text = path.read_text(encoding="utf-8")
        rel = path.relative_to(ROOT)
        for number, line in enumerate(text.splitlines(), start=1):
            if STAND_IN.search(line):
                problems.append(f"{rel}:{number}: stand-in word: {line.strip()}")
            if TEST_BRANCHES.search(line):
                problems.append(f"{rel}:{number}: test-only branch: {line.strip()}")
        for match in TEST_IMPORTS.finditer(text):
            number = text.count("\n", 0, match.start()) + 1
            problems.append(f"{rel}:{number}: test import: {match.group(0).strip()}")
    return problems


def check_migrations() -> list[str]:
    problems: list[str] = []
    for path in sorted(MIGRATIONS.glob("*.py")):
        text = path.read_text(encoding="utf-8")
        rel = path.relative_to(ROOT)
        defines_function = re.search(
            r"create\s+(or\s+replace\s+)?function", text, re.IGNORECASE
        )
        for match in INSERTS.finditer(text):
            if not defines_function:
                problems.append(
                    f"{rel}: inserts into {match.group(1)} outside a trigger"
                )
        for match in BULK.finditer(text):
            table = match.group(1).split(".")[-1].removesuffix("_table")
            if table not in {t.split(".")[-1] for t in SEEDABLE}:
                problems.append(f"{rel}: seeds {match.group(1)}")
    return problems


def main() -> int:
    files = production_files()
    problems = check_code(files) + check_migrations()
    print(f"Checked {len(files)} production files and the migrations.")
    if problems:
        print(f"{len(problems)} problem(s):")
        for problem in problems:
            print(f"  {problem}")
        return 1
    print("No stand-in code, test imports, test-only branches or seeded fake data.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
