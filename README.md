# SlotSync

**Find when your friends are actually free.** SlotSync is a web app that helps college students across Indian universities see when specific people are free at the same time. Pick friends, people across groups or a whole group, and SlotSync finds the windows when every one of them is known to be free.

**Status:** the functional MVP and visual finishing are complete (milestones 0 to 17, 80 merged pull requests). MVP release validation (milestone 18) is next. See the [roadmap](ROADMAP.md).

## Highlights

- **Availability engine.** A pure, time-zone-aware interval engine over recurring timetables, holidays, exams, cancellations and private busy blocks. Intervals are half-open, and a person whose timetable isn't confirmed counts as Unknown, never Free.
- **Privacy and authorization in the backend.** ES256 JWT validation for email/password and Google sign-in, one central privacy policy across friends, blocks and groups, and least-privilege database roles. Busy-block details stay private in API responses, sharing and logs.
- **Timetable import.** Students can import a timetable from an image, read in their own browser, or from pasted text.
- **Tested end to end.** pytest, Vitest and Playwright suites, database integration tests against a real local Supabase, axe-core WCAG 2.2 accessibility checks and a bundle-size budget, all run in GitHub Actions CI on every pull request.
- **Documented decisions.** Every design choice is recorded in the [decision register](DECISIONS.md), with product and technical designs alongside.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS |
| Backend | Python 3.13, FastAPI (modular monolith), OpenAPI-generated TypeScript types |
| Database | PostgreSQL (Supabase), SQLAlchemy, Alembic migrations |
| Auth | Supabase Auth: email/password and Google OAuth |
| Testing and CI | pytest, Vitest, Playwright, axe-core, GitHub Actions |

FastAPI owns application logic and authorization. The Common Ground design experiments are preserved on the `experiment/magnetic-field` branch.

## Run locally on Windows

Use Node.js 26 with npm and Python 3.13 with uv. Check registry access and create the requested D: caches from PowerShell before installing packages. The cache paths must be writable by your account.

```powershell
Invoke-WebRequest -Uri 'https://registry.npmjs.org/next/latest' -TimeoutSec 15 -ErrorAction Stop | Select-Object StatusCode
Invoke-WebRequest -Uri 'https://pypi.org/simple/fastapi/' -TimeoutSec 15 -ErrorAction Stop | Select-Object StatusCode
New-Item -ItemType Directory -Force -Path 'D:\Projects\.cache\npm','D:\Projects\.cache\uv' -ErrorAction Stop | Out-Null
uv --no-cache python find --no-python-downloads 3.13
```

Run each service in its own terminal. If the lockfiles are missing, run the commented bootstrap command in each terminal once before using the locked install command.

**API**

```powershell
Set-Location D:\Projects\SlotSync\services\api
$env:UV_CACHE_DIR = 'D:\Projects\.cache\uv'
# First run only if uv.lock is missing:
# uv lock --python 3.13 --no-python-downloads
uv sync --locked --python 3.13 --no-python-downloads
uv run --locked python --version
uv run --locked uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Web**

```powershell
Set-Location D:\Projects\SlotSync\apps\web
$env:npm_config_cache = 'D:\Projects\.cache\npm'
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }  # then add the publishable key
# First run only if package-lock.json is missing:
# npm.cmd install --package-lock-only
npm.cmd ci
npm.cmd run dev -- --hostname localhost --port 3000
```

| Service | Local URL |
| --- | --- |
| Web | [http://localhost:3000](http://localhost:3000) |
| API | [http://127.0.0.1:8000](http://127.0.0.1:8000) |
| API liveness | [http://127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health) |
| API documentation | [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) |

`NEXT_PUBLIC_API_BASE_URL` is visible in the browser. Restart the dev server after changing `.env.local` and set the value before running a production build. Use `localhost` for the frontend address because CORS matches the browser origin exactly, including scheme, host, and port.

## Local Supabase

Local Supabase supplies PostgreSQL and Supabase Auth in Docker. Its configuration is [`supabase/config.jsonc`](supabase/config.jsonc), the JSON-with-comments format written by Supabase CLI 3.x. Install the CLI once with Scoop, keeping Scoop on D:, and hold it at the version CI will use.

```powershell
[Environment]::SetEnvironmentVariable('SCOOP','D:\Projects\Tools\scoop','User')
$env:SCOOP = 'D:\Projects\Tools\scoop'
irm get.scoop.sh | iex
scoop install supabase
scoop hold supabase
supabase --version   # expect 3.5.0
```

Start and stop the stack from the repository root. The first start downloads about 3.9 GB of images into Docker's storage on D:; later starts take seconds.

```powershell
Set-Location D:\Projects\SlotSync
supabase start
supabase status
supabase stop
```

| Service | Local URL |
| --- | --- |
| Supabase API gateway (Auth at `/auth/v1`) | `http://127.0.0.1:54321` |
| PostgreSQL | `127.0.0.1:54322` |
| Studio dashboard | [http://127.0.0.1:54323](http://127.0.0.1:54323) |
| Auth signing keys (JWKS) | [http://127.0.0.1:54321/auth/v1/.well-known/jwks.json](http://127.0.0.1:54321/auth/v1/.well-known/jwks.json) |

The stack runs only Postgres, Auth, the Kong gateway, Studio, postgres-meta and the Mailpit local email server. Realtime, Edge Functions, Analytics and the PostgREST Data API are disabled, so the browser cannot reach application tables directly. Storage runs for profile photos only: its one bucket, `profile-photos`, is private and has no policies, so only the API can use it, with the secret key (Task 033). Auth requires email confirmation, a 10-character minimum password, and exact redirect URLs on `http://localhost:3000`. Local access tokens are signed with ES256 and the public key is served at the JWKS URL, matching hosted Supabase. `supabase status` prints the local keys; they are throwaway development values, but keep the secret key out of commits and logs anyway.

## Database roles and migrations

Application tables live in the `app` schema, which the browser-facing Supabase roles cannot use. Two login roles separate duties:

| Role | Used by | Can |
| --- | --- | --- |
| `slotsync_migrator` | Alembic only | Own and change the `app` schema |
| `slotsync_app` | The running API | Read and write rows in `app`, nothing else |

[`db/bootstrap/roles.sql`](db/bootstrap/roles.sql) creates both roles, the schema, their privileges, the `btree_gist` extension (which the timetable's no-overlap constraint needs, and which only the administrator may install), and a trigger that deletes a user's application data when their Supabase Auth account is deleted. It is idempotent and contains no passwords. With local Supabase running, set it up once from `services/api`:

```powershell
Set-Location D:\Projects\SlotSync\services\api
$env:UV_CACHE_DIR = 'D:\Projects\.cache\uv'
uv run --locked python scripts/bootstrap_db.py --write-env
uv run --locked alembic upgrade head
```

`--write-env` generates random passwords and writes two gitignored files: `.env` holds `DATABASE_URL` for the API (the `slotsync_app` role) and `.env.migrations` holds `MIGRATION_DATABASE_URL` for Alembic (the `slotsync_migrator` role). The API never reads the migration credentials. Whenever `roles.sql` changes (for example when milestone 9 added `btree_gist`), rerun the bootstrap before `alembic upgrade head`. After `supabase db reset`, rerun the bootstrap with both passwords taken from those files (`SLOTSYNC_MIGRATOR_PASSWORD`, `SLOTSYNC_APP_PASSWORD`, without `--write-env`), then upgrade again.

Create and check migrations from `services/api`:

```powershell
uv run --locked alembic revision --autogenerate -m "describe the change"   # review the generated file by hand
uv run --locked alembic upgrade head
uv run --locked alembic check            # models and migrations agree
uv run --locked pytest -m integration    # least-privilege tests against local Supabase
```

Alembic only compares and changes the `app` schema. Supabase owns `auth`, `storage` and `public`. CI's `integration` job starts local Supabase, bootstraps the roles twice, migrates a clean database, runs `alembic check`, a full downgrade and upgrade round trip, and the integration tests.

## API authentication

Supabase Auth signs each user's access token with an ES256 key and publishes the public key at `/auth/v1/.well-known/jwks.json`. The API verifies tokens itself with that public key, so it needs no Supabase secret key for sign-in. It uses the secret key only for the private profile photo bucket. A protected endpoint accepts a request only with `Authorization: Bearer <access token>` and only after all of these checks pass:

1. The token is at most 8 KB and well formed.
2. Its `alg` is on the server's allow-list (`ES256`). The token never chooses the algorithm, so `none` and HS256 key-confusion tokens fail.
3. Its `kid` matches a published key, and the signature verifies.
4. `iss` is exactly `<SUPABASE_URL>/auth/v1`, `aud` includes `authenticated`, `role` is `authenticated`, and `exp` and `iat` are valid within 30 seconds of clock skew.
5. `sub` is a UUID, and the session is not anonymous.

Every failure returns the same `401 {"detail":"Not authenticated"}`, so callers cannot tell which check failed. Reasons are logged at debug level, never with the token. The API ignores cookies, which rules out cross-site request forgery. Public keys are cached for 10 minutes, and an unknown `kid` triggers at most one refetch a minute. A signed-out token stays valid until it expires, at most 1 hour (decision D7).

`GET /api/v1/me` is the first protected endpoint. It creates the caller's `app.users` row on first use and returns its `id`, `created_at` and profile. Add `SUPABASE_URL=http://127.0.0.1:54321` to `services/api/.env` next to `DATABASE_URL`. For profile photos also add `SUPABASE_SECRET_KEY=` with the secret key `supabase status` prints, then run `uv run --locked python scripts/ensure_photo_bucket.py` once; without the key the API still runs and photo uploads answer `503 photo_storage_unavailable`. The code lives in [`app/auth/jwt.py`](services/api/app/auth/jwt.py) (verification), [`app/auth/dependencies.py`](services/api/app/auth/dependencies.py) (the `CurrentUser` dependency) and [`app/users/router.py`](services/api/app/users/router.py).

## Profiles and onboarding

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/me` | The caller's account, with `profile` set to `null` until onboarding finishes. |
| `POST /api/v1/me/profile` | Create the caller's profile once. `409 username_taken` or `409 profile_exists`, `422` for invalid fields. |
| `PATCH /api/v1/me/profile` | Edit your own profile. Sending `username` is a `422`: usernames are permanent. |
| `GET /api/v1/me/deletion` | What deleting your account would do: each group you own and who inherits it (`heir: null` means the group is deleted). |
| `DELETE /api/v1/me` | Delete your account at once and for good. The body `{"confirm_username": ...}` must be your username (`422 confirmation_mismatch`). Needs `SUPABASE_SECRET_KEY` (`503 deletion_unavailable` without it). |
| `GET /api/v1/universities?q=` | Search the seeded university list, prefix matches first, at most 20 results. |

None of these takes a user id. The caller is always the verified token's subject, so nobody can read or change someone else's profile through them. The database enforces the same rules as the API (see [`app/profiles/models.py`](services/api/app/profiles/models.py)), and its unique constraint decides username races. The university list is seeded by the migration and is read-only for `slotsync_app`.

After changing an endpoint, regenerate the shared contract: run `uv run --locked python scripts/export_openapi.py` in `services/api`, then `npm run gen:api` in `apps/web`, and commit both generated files.

## People, blocking and privacy

Milestone 7 adds friendships, blocking and privacy settings. Every route needs a finished profile (`403 profile_required` otherwise), names people by their permanent username, and sends `Cache-Control: no-store`.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/people/{username}` | Exact, case-insensitive lookup. Returns name, username and your relationship (`self`, `none`, `outgoing_request`, `incoming_request`, `friends`, `blocked`). `details` (university and optional fields) only for friends and yourself. Unknown usernames and people who blocked you get the same `404 person_not_found`. |
| `GET`, `POST /api/v1/friend-requests` | Your pending requests, or send one. `409` for `already_friends`, `request_exists`, `incoming_request_exists` (accept theirs instead), `pending_limit_reached` (50) or `you_blocked`. |
| `POST /api/v1/friend-requests/{username}/accept` and `/decline`, `DELETE /api/v1/friend-requests/{username}` | Accept or decline their request, or cancel yours. |
| `GET /api/v1/friends`, `DELETE /api/v1/friends/{username}` | Your friends, or end a friendship without the other person's approval. |
| `GET /api/v1/blocks`, `PUT` and `DELETE /api/v1/blocks/{username}` | Your blocked list, block (ends any friendship or request), unblock (restores nothing). |
| `GET`, `PATCH /api/v1/me/privacy` | Your default visibility (`full` or `availability`), each group's setting, and for each friend or group co-member what they see and why. |
| `PUT`, `DELETE /api/v1/me/privacy/overrides/{username}` | Choose what one person sees, or remove that setting. Only for current friends and group co-members (`409 no_relationship`). |
| `PUT`, `DELETE /api/v1/me/privacy/groups/{group_id}` | Choose what one of your groups sees, or let it follow your default. Members only. |

Visibility is decided in one pure function, [`app/privacy/policy.py`](services/api/app/privacy/policy.py): yourself, then blocks, then a relationship, then a per-person override, then the most restrictive shared group, then your default. Each pair of people is stored once in `app.friendships`, in a fixed order, so the primary key settles duplicate and crossed requests. A per-pair advisory lock keeps a request from surviving a simultaneous block.

## Groups and invitations

Milestone 8 adds private groups, invitation links and personal links with QR codes. The same rules apply: a finished profile, usernames instead of user ids, and `Cache-Control: no-store`.

| Endpoint | Purpose |
| --- | --- |
| `GET`, `POST /api/v1/groups` | Your groups, or create one (you become owner and first member, and it gets a 7-day link). `409 group_limit_reached` after 20 owned groups. |
| `GET`, `PATCH`, `DELETE /api/v1/groups/{group_id}` | The group and its roster, rename, delete. Anyone who is not a member gets the same `404 group_not_found` as a missing group; members get `403 owner_only` for rename and delete. |
| `POST /api/v1/groups/{group_id}/leave` | Leave. The owner gets `409 owner_must_transfer`. |
| `POST /api/v1/groups/{group_id}/transfer`, `DELETE /api/v1/groups/{group_id}/members/{username}` | Owner only: hand the group to another member, or remove one. |
| `GET`, `POST /api/v1/groups/{group_id}/invites`, `DELETE .../invites/{invite_id}` | Active links (any member), create one with an expiry and use limit, or withdraw one (owner only). |
| `POST /api/v1/invites/preview`, `POST /api/v1/invites/accept` | With `{"token": ...}` in the body. A group link shows the group name, who shared it and the expiry, then joins; a personal link shows its owner's card, then sends them a friend request. Every unusable link gives `404 invite_not_valid`. Retrying never joins or asks twice. |
| `GET`, `POST`, `DELETE /api/v1/me/invite` | Your personal link: read it, replace it (the old one stops working), or withdraw it. |

Joining locks the group row and then the link row, so two people racing for a link's last place are served one after the other ([`app/invites/service.py`](services/api/app/invites/service.py)). The database guarantees that a group's owner is always a member with a deferred foreign key, and hands a group to its longest-standing member if the owner's account is deleted ([migration](services/api/migrations/versions/2026_12_09_0711-c65c1c3be44a_create_groups.py)).

## Timetable and readiness

Milestone 9 adds semesters, the regular weekly timetable and readiness. The same rules apply: a finished profile, usernames instead of user ids, and `Cache-Control: no-store`. Times travel as `HH:MM` in the semester's time zone.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/me/timetable` | Your active semester with its classes, or `null`, and your ended semesters. |
| `GET`, `POST /api/v1/me/semesters` | Your semesters, or start one with `{year, term, timezone}`. `409 semester_active` while one is running unless you send `end_current: true` (Start next semester), and `409 semester_number_taken` for a number you already used. |
| `GET`, `PATCH`, `DELETE /api/v1/me/semesters/{id}` | Read one, change its time zone (with `base_version`; this needs a new confirmation), or delete it with its classes. |
| `POST /api/v1/me/semesters/{id}/end` | End the active semester. Ended semesters are read-only (`409 semester_ended`). |
| `PUT /api/v1/me/semesters/{id}/classes` | Save the whole week with `base_version`, the classes, and optionally `confirm: true`. `422 classes_overlap` lists the overlapping pairs, and `409 stale_version` means someone saved first. |
| `POST /api/v1/me/semesters/{id}/confirm` | Confirm the timetable is complete, sending the `revision` you saw (`409 stale_revision`). An empty week can be confirmed. |
| `GET /api/v1/timezones` | The time zone names the API accepts. |
| `GET /api/v1/people/{username}/timetable` | A friend's or group co-member's active timetable, decided by privacy: full, or availability-only with no subject, classroom or semester number. `404 person_not_found` when blocked, `403 no_relationship` otherwise. |

The web pages are `/timetable` (start a semester, edit and confirm the week, grid or agenda), `/timetable/semesters/[id]` (an ended semester) and the timetable section of `/people/[username]`. Home shows the setup state and today's schedule from `GET /api/v1/me/day`.

To follow one save in request order, read [`app/timetable/editor.tsx`](apps/web/app/timetable/editor.tsx) (the week held in the browser and checked before sending), [`app/timetable/actions.ts`](apps/web/app/timetable/actions.ts) (the server action that adds the access token), [`app/timetable/router.py`](services/api/app/timetable/router.py), [`app/timetable/service.py`](services/api/app/timetable/service.py) (`replace_classes`: lock, version check, overlap check, deferred constraint, revision bump) and [`app/timetable/rules.py`](services/api/app/timetable/rules.py) (the pure rules). The [migrations](services/api/migrations/versions/2026_12_09_1345-fcd8de95c5fc_create_timetable.py) hold the database's own guarantees.

## Timetable import from an image or pasted text

Milestone 10 reads a timetable photo, screenshot or pasted text into a proposal that the editor shows as unsaved rows. Nothing is stored, and saving still goes through `PUT .../classes`. The OCR runs locally on the API server (RapidOCR on onnxruntime, CPU only, no external service), so the first image after a start takes about 2 s while the models load and the API needs about 0.5 GB more memory.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/me/semesters/{id}/extract` | The image file as the raw request body (PNG, JPEG or WebP, up to 8 MB and 40 megapixels). `413 too_large` or `too_many_pixels`, `415 unsupported_type`, `422 unreadable`. 10 per person per hour. |
| `POST /api/v1/me/semesters/{id}/extract-text` | `{"text"}` of up to 20,000 characters: spreadsheet or web-table cells, a CSV export, or lines like `Mon 9:00-9:50 Physics (A-101)`. 30 per person per hour. |
| `POST /api/v1/me/semesters/{id}/extract-words` | `{"image", "width", "height", "words"}`: lines of text the browser read, each `{"text", "box": [x0, y0, x1, y1], "score"}` in a `width` x `height` space, plus a base64 copy of the image (at most 4 MB) for its table lines. At most 3,000 lines. 20 per person per hour. Works with `EXTRACTION_IMAGES=false`. |

Since Task 038 ([decision 126](DECISIONS.md)) the import panel reads images in the student's browser and calls `extract-words`, so image import works while the server's own image reading is off. `npm run build` first runs `scripts/ocr-assets.mjs`, which downloads the pinned RapidOCR wheel, checks its SHA-256 and writes the reader's models, ONNX Runtime's engine and the bundled reader worker to `apps/web/public/ocr/` (not committed). `npm run ocr:assets` does the same for `npm run dev`.

All three need your active semester (`404 semester_not_found`, `409 semester_ended`), answer `429 rate_limited` with `Retry-After`, and image reads can answer `503 extraction_busy` or `extraction_timeout`. A server too small for image reading runs the API with `EXTRACTION_IMAGES=false` (image reads answer `503 extraction_unavailable`) and the web app with `TIMETABLE_IMAGE_IMPORT=off`, which now only stops the panel falling back to server reading in browsers that can't run the reader. A layout the reader does not recognise returns `layout: "not_recognised"` with no classes. Each proposed class carries `flags` saying what to check, and the editor will not save until flagged classes are marked "Looks right".

To follow an image in request order, read [`import.tsx`](apps/web/app/timetable/import.tsx), the route handler [`semesters/[id]/extract/route.ts`](apps/web/app/timetable/semesters/[id]/extract/route.ts), [`app/extraction/router.py`](services/api/app/extraction/router.py) (limits and error mapping) and [`app/extraction/service.py`](services/api/app/extraction/service.py). Accuracy checks run with `uv run --locked pytest tests/extraction` against the synthetic fixtures in `tests/extraction/fixtures`; regenerate them with `scripts/make_extraction_fixtures.py`.

## Schedule changes, private commitments and exams

Milestone 12 adds the facts that change a normal week. They follow the timetable rules above: the owner only, a finished profile, `Cache-Control: no-store`, and `HH:MM` times in the semester's zone.

| Route | What it does |
| --- | --- |
| `GET /api/v1/me/semesters/{id}/cancellations` | Classes you marked as not happening on a date. |
| `PUT`, `DELETE /api/v1/me/semesters/{id}/cancellations/{class_id}/{date}` | Cancel one class on one date, or restore it. The date must be on the class's weekday (`422 not_class_weekday`). Readiness is unchanged. |
| `GET`, `POST /api/v1/me/semesters/{id}/holidays`, `PUT`, `DELETE .../holidays/{holiday_id}` | Personal holidays of 1 to 60 days with a label only you see. Classes don't count on those days. |
| `GET`, `POST /api/v1/me/semesters/{id}/exam-periods` | Up to 4 non-overlapping exam periods, whole days unless you give times. Inside one, exams replace regular classes. |
| `GET`, `PATCH`, `DELETE .../exam-periods/{period_id}` | Read, move (with `base_version`) or delete a period. Moving it needs the exams confirmed again. |
| `PUT .../exam-periods/{period_id}/exams`, `POST .../confirm` | Save the period's whole exam list (optionally confirming it), or confirm it with the `revision` you saw. Exam readiness is separate from the regular week's. |
| `GET`, `POST /api/v1/me/busy-blocks`, `PUT`, `DELETE .../busy-blocks/{id}` | Private one-off commitments, up to 31 days each. The label is returned only here and in `/me/day`, never to anyone else, in logs or in errors. |
| `GET /api/v1/me/day?date=` | Your own day as it will happen, for Home's Today list: classes with their status (`on`, `cancelled`, `holiday`, `replaced_by_exams`), exams and your commitments. |

The web pages are the "Changes to your week" and Exams sections of `/timetable`, `/timetable/exams` and `/timetable/busy` (Private commitments). Friends and group members still see only the regular timetable of decision 076.

To follow these facts into the engine, read [`app/availability/load.py`](services/api/app/availability/load.py) (seven queries for any number of people, no labels), [`exceptions.py`](services/api/app/availability/exceptions.py) and [`resolver.py`](services/api/app/availability/resolver.py) (the order in decision 087).

## Availability engine

Milestone 11 adds the engine that answers "when is everyone free?" and will answer "who is free right now?". Since milestone 12 its facts include exams, cancellations, holidays and private busy blocks, and since milestone 13 the search below calls it.

Read it in this order: [`intervals.py`](services/api/app/availability/intervals.py) (half-open interval operations), [`localtime.py`](services/api/app/availability/localtime.py) (wall-clock rules to UTC, daylight saving), [`regular.py`](services/api/app/availability/regular.py) (semesters and classes to coverage and busy time), [`resolver.py`](services/api/app/availability/resolver.py) (every fact to one person's coverage and busy time), [`timeline.py`](services/api/app/availability/timeline.py) (one person's Free, Busy and Unknown), [`search.py`](services/api/app/availability/search.py) (common windows and explanations) and [`now.py`](services/api/app/availability/now.py) (free-until).

```powershell
cd D:\Projects\SlotSync\services\api
uv run --locked pytest tests/availability
uv run --locked python scripts/benchmark_availability.py
```

The first command runs the PRD acceptance cases and the Hypothesis property tests, which compare the engine with a minute-by-minute recomputation on random schedules. The second times the engine on synthetic workloads. Its numbers depend on the machine, and they exclude the database and HTTP.

## Find a time

Milestone 13 adds common availability search. It needs a finished profile and answers with `Cache-Control: no-store`.

| Route | What it does |
| --- | --- |
| `GET /api/v1/availability/people` | Who you may search with: friends and group members whose schedule you may read, and your groups with those members. People with a block either way are not offered. |
| `POST /api/v1/availability/search` | The exact times when everyone picked is confirmed free, and why there are no more. Takes usernames, `include_me`, a preset (`today`, `tomorrow`, `next_7_days`) or custom dates with optional times, a display zone, a minimum of 5 to 1,440 minutes and up to four daily ranges. If anyone picked can't be searched, the whole search is refused (`403 participants_unavailable`). 60 searches a minute per person. |

The web page is `/find`, linked from Home, every group page and the page of anyone whose timetable you can see. The search lives in the page address, so reloading repeats it. Results come as a list or a list and calendar, earliest or longest first.

Read it in request order: [`app/discovery/router.py`](services/api/app/discovery/router.py), [`query.py`](services/api/app/discovery/query.py) (dates to instants), [`service.py`](services/api/app/discovery/service.py) (the snapshot, `decide_many`, loading and the engine), then [`apps/web/app/find/page.tsx`](apps/web/app/find/page.tsx), [`lib/find.ts`](apps/web/lib/find.ts) and [`lib/find-days.ts`](apps/web/lib/find-days.ts).

```powershell
cd D:\Projects\SlotSync\services\api
uv run --locked pytest tests/discovery
uv run --locked pytest -m integration tests/integration/test_search_api.py
uv run --locked python scripts/benchmark_search.py
```

The first command checks the date rules without a database. The second runs the PRD acceptance cases through real HTTP requests against the local database. The third seeds 50 synthetic students, times real search requests and deletes the students again. Its numbers depend on the machine.

## Free right now

Milestone 14 shows, on Home, which friends are known to be free at this moment and until when. Only accepted friends count, never group-only members, and a friend with a missing or unconfirmed timetable is counted but not listed.

| Route | What it does |
| --- | --- |
| `GET /api/v1/availability/now` | Friends known free now, each with `free_until` and why it ends (`busy`, `coverage_end` or `horizon`), how many friends were checked, and `next_check_at`, the next time anyone's status changes. 30 checks a minute per person. |
| `GET /home/free-now` (web) | The same answer for Home's refreshes. The web server adds the access token, so the browser never holds it. |

Home refreshes the list at `next_check_at`, at least every 5 minutes while the tab is visible, when you come back to the tab, and with backoff after a failure. Each friend disappears at their own free-until even if a refresh fails, and after 10 minutes without a successful refresh the list is hidden (decisions 097 to 100).

Read it in request order: [`app/discovery/now.py`](services/api/app/discovery/now.py), [`app/availability/now.py`](services/api/app/availability/now.py) (`observe`), then [`apps/web/app/home/free-now.tsx`](apps/web/app/home/free-now.tsx) and [`lib/free-now.ts`](apps/web/lib/free-now.ts).

```powershell
cd D:\Projects\SlotSync\services\api
uv run --locked pytest tests/availability/test_now.py
uv run --locked pytest -m integration tests/integration/test_free_now_api.py
uv run --locked python scripts/benchmark_now.py
cd ..\..\apps\web
npx vitest run lib/free-now.test.ts app/home/free-now.test.tsx
```

The first command checks free-until and the next change without a database. The second runs AC-20, AC-10 and AC-29 against the local database with a pinned clock. The third times real requests for 25 and 200 friends. The last checks the refresh, stale and access-loss rules with fake timers.

## Sharing and notifications

Milestone 15 adds sharing search results and in-app notifications.

On `/find`, **Copy text** and **Share on WhatsApp** send only the confirmed free times, the days searched, the minimum length, the time zone and when the result was made, with a note that schedules may change. Names appear only if you tick **Include names**. Nothing is sent to SlotSync (decision 101).

| Route | What it does |
| --- | --- |
| `GET /api/v1/notifications` | Your notifications, newest first, 30 a page with `cursor`. Each is worded on the server against current state. |
| `GET /api/v1/notifications/unread-count` | `{count}` for the Notifications link. |
| `POST /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all` | Mark one, or everything up to `up_to`, as read. |
| `GET`, `PUT /api/v1/me/notification-preferences` | One on/off switch per event type, all on by default. |
| `/notifications`, `/settings/notifications` (web) | The notification centre and its settings. |

Events: friend request received or accepted, removed from a group, became a group's owner, group deleted (decisions 102 to 105).

Read it in request order: [`app/notifications/service.py`](services/api/app/notifications/service.py) (`notify`, then `list_notifications`), [`app/notifications/rules.py`](services/api/app/notifications/rules.py), then [`apps/web/app/notifications/page.tsx`](apps/web/app/notifications/page.tsx) and [`lib/share.ts`](apps/web/lib/share.ts).

```powershell
cd D:\Projects\SlotSync\services\api
uv run --locked pytest tests/notifications
uv run --locked pytest -m integration tests/integration/test_notifications_api.py tests/integration/test_notification_schema.py
cd ..\..\apps\web
npx vitest run lib/share.test.ts lib/notifications.test.ts components/notifications-link.test.tsx
```

The first command checks who gets a notification and how each one reads after a block, a deleted account or a lost membership, without a database. The second runs AC-22 and the schema constraints against the local database. The last checks the share text, the link rules and the unread count's refresh timing.

## Profile photos, navigation and the whole MVP

Milestone 16 joins every feature into one app and checks it with real accounts.

**Profile photos.** Upload one on `/profile`. The API turns it upright, crops it square, shrinks it to 256 pixels and stores it as WebP in the private `profile-photos` Storage bucket, so the original and its location tags are never kept. Choose who sees it (Everyone, Friends or No one, default Friends) beside the upload or on `/settings/privacy`. Anyone else sees the default avatar. The browser receives a signed link that expires within an hour, so a removed friend may still see an already loaded photo for up to an hour (decisions 106 to 110).

| Route | What it does |
| --- | --- |
| `GET`, `PUT`, `DELETE /api/v1/me/photo` | Your photo link and audience; upload as the raw request body (PNG, JPEG or WebP, up to 5 MB); remove. 10 uploads an hour. |
| `PUT /api/v1/me/privacy/photo` | `{"photo_visibility": "everyone" \| "friends" \| "no_one"}`. |
| `POST /profile/photo` (web) | Same-origin route handler the upload form posts to. |

`uv run --locked python scripts/sweep_photos.py --dry-run` lists photo files that no profile names (for example after an account is deleted); run it without `--dry-run` to delete them.

**Navigation.** Every signed-in page shares one shell: Home, Timetable, Find a Slot and People as a sidebar on wide screens and a bottom bar on phones, plus Notifications, Profile, Settings and Sign out. Tab once on any page to reach "Skip to content". The styling is deliberately plain until milestone 17 (decision 111).

### Try the whole MVP locally

Start local Supabase, the API (with `SUPABASE_SECRET_KEY` set and the bucket created, see [API authentication](#api-authentication)) and the web app, then use two browsers, or one normal and one private window, so two accounts can be signed in at once.

1. In the first window, sign up at `http://localhost:3000/sign-up`, confirm the email in Mailpit at `http://127.0.0.1:54324` and finish onboarding.
2. Open **Timetable**, add a class or import a screenshot, save and press **Confirm**.
3. Open **People** → **Groups**, create a group and copy its invitation link.
4. In the second window, open the invitation link, sign up through it, confirm the email and finish onboarding. You return to the invitation: press **Join group**. Enter and confirm a timetable too.
5. From the second account, search the first account's username on **People** and send a friend request. In the first window, open **Notifications** and accept it.
6. On **Profile**, upload a photo in either account and check that the other one sees it on the person's page. Switch the audience to No one and reload the other window: the default avatar is back, because the API now answers `photo_url: null`.
7. Open **Find a Slot**, choose the group, a day and a minimum length, and search. Copy the share text.
8. On **Home**, **Free right now** lists friends who are free at this moment.
9. Sign out and sign back in: everything is still there because it lives in PostgreSQL and Storage.

CI runs the same journey with three accounts in [`e2e/journey.spec.ts`](apps/web/e2e/journey.spec.ts) (decision 112). [`docs/reference/acceptance-traceability.md`](docs/reference/acceptance-traceability.md) shows which test covers each acceptance criterion; it is generated by `python3 scripts/ci/traceability.py`, and CI fails when it is out of date or a criterion has no test (decision 114). `python3 scripts/ci/audit_no_fakes.py` checks that production code holds no stand-in data or test-only branches (decision 113).

## Web sign-in and sessions

The web app signs students in with Supabase Auth and keeps the session in HTTP cookies through `@supabase/ssr`. Copy `apps/web/.env.example` to `.env.local` and paste the publishable key that `supabase status` prints. With local Supabase, the API and the web app running, open [http://localhost:3000/sign-up](http://localhost:3000/sign-up). Confirmation emails arrive in Mailpit at [http://127.0.0.1:54324](http://127.0.0.1:54324).

| Path | What happens |
| --- | --- |
| `/sign-up` | Server action creates the account. Email confirmation is required, and the notice is identical whether or not the address already has an account. |
| `/auth/callback` | The confirmation link (and later Google) returns here with a one-time code, which is exchanged for a session. |
| `/auth/confirm` | Verifies `token_hash` links, which also work in a different browser. |
| `/sign-in` | Server action signs in. One generic error covers a wrong password, an unknown email and an unconfirmed email. `?next=` accepts only same-site paths. |
| `/onboarding` | Protected. A four-step wizard: name and permanent username, university, optional details, then review. Finish creates the profile with one request. People who already have a profile are sent to `/home`. |
| `/home` | Protected and needs a profile. The page verifies the session with `getClaims()`, sends the access token to `GET /api/v1/me` as a Bearer header, and is never cached. Shows the profile, setup progress (including exams still to confirm) and today's schedule. |
| `/people` | Protected and needs a profile. Find someone by exact username, answer requests, see your friends and blocked list, and share your personal invitation link and QR code. |
| `/people/{username}` | A person's page: their details if you are friends, friend-request actions, Remove friend and Block, each behind a confirmation step. |
| `/settings/account` | Protected and needs a profile. Delete your account: lists what is deleted and who inherits each group you own, and asks you to type your username. Afterwards you are signed out and land on Sign in. |
| `/settings/privacy` | Who sees your photo, your default visibility, a setting for each group, and a setting for each friend or group co-member, each with a plain explanation of what they see. |
| `/groups` | Your groups and a form to create one. |
| `/groups/{id}` | Members only: the roster, invitation links to copy, what this group sees of you, and for the owner rename, links, transfer, remove and delete, each risky step behind a confirmation. |
| `/invite/{token}` | Opens an invitation. Signed out, it shows no details and offers sign-up or sign-in; `/invite/{token}/start` remembers the invitation in a short cookie so new people return here after confirming their email and finishing onboarding. Signed in, it shows the preview and a Join or Send friend request button. |
| `/profile` | Protected and needs a profile. Upload or remove a photo and choose who sees it. Edit everything except the username, and set or change a password (Google accounts can add one). Supabase's secure password change is on, so an older session must enter a code sent by email first. |
| `/forgot-password` | Emails a password reset link. The notice is the same whether or not the address has an account. The link works in the browser that asked for it. |
| `/auth/recovery` | The reset link returns here with a one-time code, which signs the user in and opens `/reset-password`. |
| `/reset-password` | Protected. Choose a new password after a reset link. |
| Sign out | Server action ends the session and returns to `/sign-in`. |

Only [`proxy.ts`](apps/web/proxy.ts) refreshes sessions, because refresh tokens are single-use. The browser bundle holds only public values. CI fails the build if it finds a database URL or secret key there. Run the browser journey with `npm run test:e2e` from `apps/web` once all three services are running. CI's `e2e` job runs it against a fresh local Supabase.

### Google sign-in

Google sign-in needs a free OAuth client from Google Cloud Console:

1. Create a project.
2. Configure the OAuth consent screen as External in testing mode, with your account as a test user.
3. Create a **Web application** OAuth client with the authorised redirect URI `http://127.0.0.1:54321/auth/v1/callback`.

Put the values in `supabase/.env` (gitignored) and restart Supabase:

```
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=...
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=...
```

**Continue with Google** starts a PKCE flow that returns through `/auth/callback`. Open the app at `localhost`, not `127.0.0.1`, so the session cookies match. Automated tests stop at Google's sign-in page, so a real Google sign-in is checked by hand.

## API container image

Milestone 18 deploys the API as a container built from [`services/api/Dockerfile`](services/api/Dockerfile): Python 3.13, the locked runtime dependencies from `uv.lock`, the code and the migrations, run by an unprivileged user with one Uvicorn worker on `$PORT`. Nothing secret is copied in; configuration comes from the environment: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CORS_ALLOWED_ORIGINS` (a JSON list such as `["https://example.vercel.app"]`) and optionally `EXTRACTION_IMAGES=false`.

```bash
cd services/api
docker build -t slotsync-api .
docker run --rm -p 8000:8000 --env-file .env slotsync-api
```

Production releases go through the manually started **Release** workflow ([`.github/workflows/release.yml`](.github/workflows/release.yml)): a backup with `scripts/backup.ps1` first, then migrations, the API and the web app in that order. [`docs/reference/deploy.md`](docs/reference/deploy.md) is the runbook, including rollback and the rehearsed restore. `/api/v1/health` reports the deployed commit, and every page sends it as `X-SlotSync-Commit`.

`scripts/measure_extraction.py` measures image reading inside the image under a host's memory and CPU limits; its use and the results that decided `EXTRACTION_IMAGES` for production are in [`docs/reference/release-validation.md`](docs/reference/release-validation.md).

## Verify everything

With both dependency environments already installed, stop the Next.js dev server and run this from any PowerShell directory.

```powershell
& 'D:\Projects\SlotSync\scripts\verify.ps1'
```

The script checks the API lockfile and environment, runs Ruff and pytest, then runs frontend lint, type checking, Vitest, a production build, and Prettier in check mode. Next.js generates route types before TypeScript runs. The formatting check runs last, and the script reports if Next.js rewrites `tsconfig.json`. Install dependencies separately using the setup commands above.

### Continuous integration

GitHub Actions runs the same checks on every pull request and on pushes to `main`, defined in [`.github/workflows/ci.yml`](.github/workflows/ci.yml). The `api` job runs Ruff and pytest with the locked uv environment on Python 3.13. The `web` job runs ESLint, type checking, Vitest, a production build, a `tsconfig.json` stability check and Prettier on Node.js 26. The workflow uses a read-only token, pins third-party actions to full commit SHAs, needs no repository secrets, and cancels superseded runs on the same branch. The `integration` job migrates a fresh local Supabase up, down and up again, checks for model drift, and runs the database and API integration tests. The `e2e` job runs the Playwright browser tests, including the three-account journey. The `api` job also runs the no-fakes audit and the acceptance traceability check. The `api` and `web` jobs also fail when the committed OpenAPI schema or the generated TypeScript types are stale. A separate workflow, [`.github/workflows/audit.yml`](.github/workflows/audit.yml), audits locked runtime dependencies for known vulnerabilities with `pip-audit` and `npm audit` on every pull request and every Monday. The release checks and their pass rules are in [`docs/reference/release-validation.md`](docs/reference/release-validation.md).

Starlette [recommends HTTPX2 for `TestClient`](https://starlette.dev/testclient/). The API keeps its locked HTTPX test dependency until HTTPX2 can be installed, resolved into `uv.lock`, and verified against the existing pytest suite. The upstream warning remains visible.

Pytest uses FastAPI's in-process `TestClient` to check the JSON and CORS headers. For a real check, start the API and run `curl -i http://127.0.0.1:8000/api/v1/health`: expect HTTP `200` and `{"status":"ok",...}`. Add `-H "Origin: http://localhost:3000"` to see the `Access-Control-Allow-Origin` header. The home page no longer has a connection check button (Task 036f).

## Read the code in request order

| File | What to look at |
| --- | --- |
| [`app/layout.tsx`](apps/web/app/layout.tsx) | The root layout supplies the document language, title, and global styles. The App Router renders the current page inside `children`. |
| [`app/page.tsx`](apps/web/app/page.tsx) | This filename maps to `/`. Signed-in visitors go straight to Home; everyone else sees a short welcome with sign-in links. |
| [`app/main.py`](services/api/app/main.py) | The `@app.get` decorator registers the method and path. Uvicorn forwards the request to FastAPI, which calls `health` and serializes its return value to JSON with HTTP 200. |
| [`test_health.py`](services/api/tests/test_health.py) | The API tests check the route contract and show that the CORS response header depends on the origin. |
| [`package.json`](apps/web/package.json) and [`pyproject.toml`](services/api/pyproject.toml) | The npm manifest defines dependencies and scripts. The Python manifest defines the interpreter range, runtime and dev dependencies, and test and lint settings. `package-lock.json` and `uv.lock` record the resolved dependencies, including transitive versions. `uv sync` creates an isolated `.venv` using Python 3.13 and `uv run` executes inside it. |

Since the web and API ports differ, the browser waits for FastAPI to grant the web origin access to the response through CORS. CORS is a browser access policy. Authentication and authorization require their own server-side checks. The health check sends no credentials and reports process liveness only.

**Try it yourself.** Set `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000/missing` in `.env.local` and restart Next.js with the API still running. Predict what the Network tab and page will show, then click the button. The request should reach FastAPI and return HTTP `404`. Restore the original URL, restart Next.js, and check again for HTTP `200`.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product requirements document](PRODUCT_DESIGN.md) | Approved product requirements, acceptance criteria, release scope, and open decisions |
| [Technical design](TECHNICAL_DESIGN.md) | Engineering boundaries, correctness rules, and development environment |
| [Design system](DESIGN.md) | Common Ground tokens, type, components, motion and visual checks |
| [Decision register](DECISIONS.md) | Decision status, rationale, and open questions |
| [Roadmap](ROADMAP.md) | Milestones, dependencies, and acceptance gates |
| [Architecture ADR](docs/adr/0001-core-application-architecture.md) | Core architecture rationale and pending infrastructure choices |
| [Agent instructions](AGENTS.md) | Contributor workflow and engineering expectations |
| [Original handover](docs/reference/SlotSync_Project_Handover.md) | Historical reference only |

Use the current product specification and decision register for scope and approvals. The historical handover may contain superseded requirements.
