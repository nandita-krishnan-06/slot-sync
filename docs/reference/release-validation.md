# Release validation protocol

Milestone 18 (Task 035) checks the MVP against the targets in the
[PRD](../../PRODUCT_DESIGN.md) before release. AC-27 asks for "agreed
protocols", so this file fixes each target's method and pass rule **before**
anything is measured. Results go in a separate report written at the end of
the milestone (Task 035h). Plan decisions D1 to D14 were approved by the owner
on 15 December 2026.

## How results are reported

Each target ends in exactly one of these states:

| State | Meaning |
| --- | --- |
| Met | Measured by the method below, and the pass rule holds. |
| Missed | Measured by the method below, and the pass rule fails. |
| Not yet measured | The method could not be run, or not on enough data. The report says why and what is missing. |

A value without its pass rule is never "met". Every number carries its date,
the commit, the environment and the method. Failures and outliers stay in the
report.

## Environments

| Name | What it is | Used for |
| --- | --- | --- |
| Local | NEBULA or a cloud container with local Supabase | Development, restore rehearsal |
| CI | GitHub Actions with a fresh local Supabase per run | Automated suites, audits |
| Production | Web on Vercel Hobby, API on Render's free tier, Supabase free project in Mumbai (D1, D2, D4) | Smoke test, deployed timings, usability sessions |

Production holds real testers' data. Nothing is seeded into it except the
smoke account and two synthetic accounts the owner creates (D11, D12).

## Targets

| Target | Requirement | Method | Pass rule | Subtask |
| --- | --- | --- | --- | --- |
| Correctness | NFR-01 | Full `pytest` and `pytest -m integration` on the release commit; the PRD cases in `tests/availability/cases.py` and the Hypothesis cross-check are part of it | Every test passes, none skipped or marked expected-to-fail | 035f |
| Automated suites | NFR-07, AC-27 | CI on the release commit: API, web, integration, end-to-end and dependency audit jobs | All jobs green; counts of tests per suite recorded | 035f |
| Search speed | NFR-04 | (1) `scripts/benchmark_search.py` and `benchmark_now.py` rerun as in decisions 096 and 100. (2) Deployed: 30 warm `POST /api/v1/availability/search` calls (the smoke account and two synthetic friends, next 7 days, 1 hour), timed from a GitHub runner and from a browser in India. (3) Cold start: first request after at least 20 minutes idle | Warm deployed p95 under 1 s. Cold start is reported separately and does not count toward the target | 035f |
| Search within 30 s | NFR-05 | Moderated sessions (D13) with 10 to 20 students who have onboarded and entered a timetable beforehand. Task: find a 1-hour slot this week with two named friends. Timed by stopwatch from Find a Slot opening to the tester reading out a result | n of at least 10, median at most 30 s, and at least 80% of testers at most 30 s. With n under 10 the state is "not yet measured" | 035g |
| Accessibility | NFR-03, AC-26 | axe in CI (decision 122); a scripted keyboard-only pass: edit and save a class, run a search, meet a transient error, retry, reach results; an NVDA pass on Windows and a pass on the owner's phone, in both themes and with reduced motion | No serious or critical axe violation; every keyboard and screen-reader step completes; findings marked serious are fixed before release | 035f |
| Privacy and authorization | NFR-02, AC-06, AC-11 | Integration suites rerun; deployed responses spot-checked as a friend with availability-only visibility; deployed API and web logs searched for busy-block labels, subjects and classrooms after a session | No private busy-block detail or hidden academic detail in any response, share text or log line | 035f |
| Google sign-in | AC-01 | By hand on production: new Google account, sign-in, onboarding, sign out, sign back in | Each step completes and lands on the expected page | 035d |
| Deployed smoke | ROADMAP 18 | Playwright smoke project against production after every deploy and daily (D11) | Three consecutive daily runs green before release | 035e |
| Cost | NFR-08 | Each service's plan and billing page checked at release; any card on file noted | Recurring cost of zero, and no service that can bill without the owner's approval | 035h |

## Dependency audit

`.github/workflows/audit.yml` runs on every pull request, on `main` and every
Monday.

- **Python:** `pip-audit` 2.10.1 audits the runtime packages that `uv.lock`
  deploys, with their hashes, against PyPI's vulnerability data. Any known
  vulnerability fails. Development tools are left out because they never run
  in production.
- **Web:** `npm audit --omit=dev --audit-level=high` audits production
  dependencies in `package-lock.json` and fails at high or critical severity.

An exception needs `--ignore-vuln` (Python) or an override (npm) and a row
here with the advisory, why it cannot be exploited in SlotSync, and a review
date.

| Advisory | Package | Why SlotSync is not exposed | Accepted | Review |
| --- | --- | --- | --- | --- |
| [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) (CVE-2026-137940): `ImageMath` integer divide or modulo of `INT32_MIN` by `-1` crashes the process; reached through a crafted TIFF | Pillow 13.0.0, no fixed release yet | The API never calls `ImageMath`, and both upload paths (`app/extraction/image.py`, `app/photos/image.py`) check magic bytes and open only PNG, JPEG or WebP (`Image.open(..., formats=[...])`), so no TIFF is decoded | By the owner, 24 December 2026 | Remove the exception as soon as Pillow publishes a fixed version, and by 31 January 2027 at the latest |

Result on 15 December 2026 at `049f90a`: no known vulnerabilities in either.

## Security headers

Reviewed on 15 December 2026. Before Task 035a the web app sent no security
headers. It now sends these on every page (`apps/web/lib/security-headers.ts`):

| Header | Value | Why |
| --- | --- | --- |
| `Content-Security-Policy` | `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` | No site may frame SlotSync; no injected `<base>` or plugin content |
| `X-Frame-Options` | `DENY` | The same for older browsers |
| `X-Content-Type-Options` | `nosniff` | Browsers use the declared type only |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Invitation tokens are in paths; other sites see the origin only |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), browsing-topics=()` | Features SlotSync never uses |
| `Strict-Transport-Security` | `max-age=63072000` | HTTPS only once deployed; ignored over plain http locally |

Deliberately left out:

- **Script and style rules** (`script-src`, `default-src`). Next.js adds
  inline scripts, and a strict policy needs a nonce per request, which makes
  every page dynamic and gives up caching. Worth revisiting after release.
- **`form-action`.** Google sign-in is a server action that redirects to the
  identity provider, and browsers apply `form-action` to that redirect.

The API serves JSON only. Its CORS policy allows only the configured web
origin (`CORS_ALLOWED_ORIGINS`), and the smoke test (035e) checks that a
foreign origin is refused on the deployed API.

## Host sizing for image reading (D3)

Measured on 15 December 2026 at `049f90a` plus Task 035b, with
`services/api/scripts/measure_extraction.py` inside the API image on a 4-vCPU
Linux cloud container, over the 14 committed extraction fixtures.

| Limits | Time per image | Peak memory | Result |
| --- | --- | --- | --- |
| None (4 vCPU) | 1.0 to 2.2 s | 555 MB one at a time; 703 MB with two at once | Fits a host with about 1 GB |
| 512 MB, 0.1 CPU (Render free) | 49 to 93 s on the 8 images read before the run was stopped | 511 MB | Every image passes the 15 s limit, so every read would answer `extraction_timeout` |

So the free API host cannot read images. Following D3, production runs the
API with `EXTRACTION_IMAGES=false` and the web app with
`TIMETABLE_IMAGE_IMPORT=off`: image reads answer `503 extraction_unavailable`
and the import panel offers pasted text only. INPUT-01 was therefore recorded
as missed on the deployed beta, while it remained tested in CI. Task 038
([decision 126](../../DECISIONS.md)) restores it: images are now read in the
student's browser and only the words reach the API, which lays them out in
milliseconds, so the free hosts are enough. Phone speed is checked in 038d. A host with
about 1 GB and a full CPU (for example Google Cloud Run, which needs a card)
would restore it.

The same container also ran the engine benchmark
(`scripts/benchmark_availability.py --repeats 10`) at 512 MB and 0.1 CPU:
typical median 6.5 ms and p95 96.0 ms; heavy (50 people, 31 days) median
998.5 ms and p95 1,102.3 ms. This is the engine alone, without the database
or network; the deployed measurement in 035f decides NFR-04.
