"""CI helper: export local Supabase's URL and throwaway keys to later steps.

Reads `supabase status -o env` output (path in argv[1]) and appends
SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY and
SUPABASE_SERVICE_ROLE_KEY to the file in argv[2] (GITHUB_ENV). Each key is
masked first: workflow commands must go to stdout, values to GITHUB_ENV.
"""

import shlex
import sys

WANTED = {
    "SUPABASE_PUBLISHABLE_KEY": ("PUBLISHABLE_KEY", "ANON_KEY"),
    "SUPABASE_SECRET_KEY": ("SECRET_KEY", "SERVICE_ROLE_KEY"),
    "SUPABASE_SERVICE_ROLE_KEY": ("SERVICE_ROLE_KEY",),
}


def main(status_path: str, github_env: str) -> None:
    values: dict[str, str] = {}
    with open(status_path, encoding="utf-8") as status:
        for line in status:
            if "=" in line:
                key, raw = line.rstrip("\n").split("=", 1)
                values[key] = shlex.split(raw)[0] if raw else ""
    with open(github_env, "a", encoding="utf-8") as out:
        for target, sources in WANTED.items():
            value = next((values[s] for s in sources if values.get(s)), "")
            if value:
                print(f"::add-mask::{value}")
                out.write(f"{target}={value}\n")
        out.write("SUPABASE_URL=http://127.0.0.1:54321\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
