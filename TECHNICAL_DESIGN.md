# Technical design

## Components and trust boundaries

Next.js App Router with React and TypeScript owns presentation and interaction. Use Tailwind CSS, shadcn/ui as a component foundation, and Lucide icons for responsive web interfaces. Supabase Auth handles identity and sign-in with Google OAuth and email/password. FastAPI validates authentication tokens server-side and owns business logic and authorization. PostgreSQL is the authoritative application database. Organise FastAPI as a modular monolith with clear boundaries for relationships, schedules, availability, and sharing.

Check token signature, issuer, audience, and expiry. Derive the actor from the validated token. Authorize each action before reading, writing or returning data. An authenticated owner can manage their own schedule, exam timetable, private commitments and privacy settings, and include themselves in search. Enforce relationship, bilateral blocking and effective visibility for reads of another person's schedule-derived information. Group administration uses current ownership and confers no wider schedule access. Keep private busy-block details inside the owner's authorized flow and internal calculation. Apply disclosure rules to responses, previews, notification opens, errors and logs. The deferred public link grants access only to the approved snapshot.

Use SQLAlchemy and Supabase-hosted PostgreSQL in production. Alembic is the sole migration authority for application-owned schemas. Use separate migration credentials and minimally privileged runtime credentials. Disable unnecessary direct application-data APIs. Keep privileged credentials on the server. Supabase Auth retains ownership of its managed schema.

### Implemented authentication and database foundation

Milestone 5 implements these boundaries ([decisions 051 to 055](DECISIONS.md)). The browser signs in directly with Supabase Auth, which stores the session in cookies. `proxy.ts` refreshes the session, and server-rendered pages verify it with `getClaims()` before forwarding the access token to FastAPI. FastAPI's `CurrentUser` dependency verifies the token against Supabase's published ES256 public keys and derives the actor from `sub`. Endpoints then read and write the `app` schema as `slotsync_app`. Only Alembic, as `slotsync_migrator`, changes the schema. Supabase owns the `auth` schema. A trigger there removes a user's application data when their account is deleted. Per-resource authorization for relationships, privacy and groups builds on `CurrentUser` in later milestones.

### Implemented profiles and onboarding

Milestone 6 adds `app.profiles` and the read-only `app.universities` list ([decisions 056 to 059](DECISIONS.md)). `GET /api/v1/me` returns the caller's profile, or `null` before onboarding. `POST /api/v1/me/profile` creates it once and `PATCH` edits it, never the username. No profile route takes a user id: the actor always comes from the verified token. Username races are settled by the database's unique constraint. `RequireProfile` refuses profile-gated features with 403. In the web app, `lib/session.ts` loads `/me` once per request and sends signed-out visitors to sign-in and people without a profile to `/onboarding`. Server actions call the API, so access tokens stay out of browser code. TypeScript types are generated from the API's OpenAPI schema.

### Implemented friendships, blocking and privacy

Milestone 7 adds `app.friendships`, `app.blocks`, `app.privacy_settings` and `app.visibility_overrides` ([decisions 061 to 065](DECISIONS.md)). A friendship or pending request is one row per pair, stored with the lower user id first, so the primary key allows one row per pair. State changes are conditional `UPDATE` and `DELETE` statements that match only the expected state, so concurrent actions have one winner. Requests and blocks for a pair are serialised by a transaction-scoped advisory lock. `app/privacy/policy.py` holds the only visibility rule, a pure function over facts loaded by `app/privacy/service.py`. Every later read of another person's schedule-derived data must call `decide()`. People are named by username in the API, and someone who has blocked the caller receives the same 404 as an unknown username.

### Implemented regular timetable and readiness

Milestone 9 adds `app.semesters` and `app.timetable_classes` ([decisions 071 to 076](DECISIONS.md)). A semester is named by its number and holds an IANA time zone. Classes are stored in wall-clock time (weekday and minutes since local midnight), never converted to UTC, so a class stays at 09:00 through a daylight-saving change and the availability engine converts to instants later. A partial unique index keeps one active semester per person, and semesters end by hand. A `btree_gist` exclusion constraint rejects overlapping classes in the database as well as in the API, and is deferrable so one save can swap two classes' times. Readiness is a pair of counters on the semester: `revision` rises only on availability-affecting changes, and the timetable is ready when `confirmed_revision` equals it. A second counter, `version`, rises on every saved change and gives optimistic concurrency. Pure rules (time parsing, overlap, whether availability changed) live in `app/timetable/rules.py`, and `app/timetable/sharing.py` reads another person's timetable only through `decide()`, with a separate response model for availability-only viewers. The web editor keeps the week in the browser and saves it whole through a server action.

### Implemented timetable extraction

Milestone 10 adds `app/extraction/` to the API ([decisions 077 to 081](DECISIONS.md)). An image request flows: the web app's route handler `/timetable/semesters/{id}/extract` checks `Origin`, adds the access token and forwards the bytes; FastAPI checks the person, the rate limit and that the semester is their active one, returns the database connection, reads the body up to 8 MB, then runs extraction on a two-thread pool with a 15 s limit. Extraction loads the image safely (`image.py`: type from magic bytes, pixel limit before decoding, orientation, downscaling), straightens it (`ocr.py`), reads words with RapidOCR, rebuilds the grid or list (`layout.py`, `grid.py`, `lines.py`, using ruled lines to find merged cells), parses times and rooms (`clock.py`, `cells.py`), then adds week-wide flags and fails safe (`service.py`). Pasted text skips OCR (`text.py`). The response is a proposal only; the editor saves through `PUT /me/semesters/{id}/classes`. Nothing is stored and logs hold counts and timings only. Accuracy is measured by `tests/extraction/` against committed synthetic fixtures, with real samples, if any, kept outside the repository (`SLOTSYNC_PRIVATE_FIXTURES`).

### Image reading in the browser

Task 038 ([decision 126](DECISIONS.md)) moves the slow part of image import, reading the words, onto the student's device. `apps/web/lib/ocr/reader.worker.ts` runs PaddleOCR's browser library in a module worker with the server's own models. `scripts/ocr-assets.mjs` bundles it with esbuild to `public/ocr/reader.js`; Next's bundler can't take OpenCV's Node branches. The worker builds an OpenCV image from an `OffscreenCanvas`, because workers have no DOM canvas, reads it, turns each line's polygon into an upright box (`protocol.ts`) and makes a shrunk grayscale JPEG. `reader.ts` starts the worker, keeps it for later images and terminates it on Cancel. The panel posts the words and the copy to the route handler `/timetable/semesters/{id}/extract-words`, which checks `Origin`, caps the body at 4.4 MB and forwards it with the access token. The API's `extract_words` scales the boxes to the copy, builds `Phrase`s and runs the same `layout.from_phrases` and `finish` as server images, under the same OCR slots and time limit. Threads need cross-origin isolation, which `next.config.ts` sends only for the editor (`/timetable` with `edit`) and `/ocr/*`. Links into the editor are plain `<a>` so the headers apply.

### Implemented availability engine

Milestone 11 adds `app/availability/`, pure code with no database, request or clock ([decisions 082 to 086](DECISIONS.md)). Milestone 13 calls it from the search API (see below). The flow inside the engine:

1. `regular.py` (the resolver) turns each person's semesters and weekly classes into confirmed coverage and busy intervals for the search window. It uses `localtime.py` to turn wall-clock rules into UTC intervals, applying the daylight-saving rules in 072 and 083.
2. `timeline.py` turns one person's facts into Free, Busy and Unknown segments: Busy is busy evidence, Free is coverage minus Busy, and the rest is Unknown.
3. `search.py` sweeps everyone's status changes in time order to build the common timeline, cuts it to the window and any time-of-day filter, keeps maximal Free stretches at least the minimum long, and explains the result. `now.py` reads one person's timeline for free-until.

`intervals.py` holds the half-open interval operations everything else uses. Milestone 12 adds exceptions, holidays, exams and private blocks to the resolver only. The PRD acceptance cases live as data in `tests/availability/cases.py`, and Hypothesis checks the engine against a minute-by-minute recomputation.

### Implemented search

Milestone 13 adds `app/discovery/` ([decisions 092 to 096](DECISIONS.md)). One `POST /api/v1/availability/search` flows:

1. FastAPI verifies the token and profile, applies the per-person rate limit, and validates the body. `query.py` (pure, with the clock passed in) turns the preset or custom dates into exact instants in the display zone and cuts them at now.
2. `service.py` starts a `REPEATABLE READ READ ONLY` transaction, resolves the usernames and calls `privacy.service.decide_many` for everyone at once. Anyone the caller may not search with refuses the whole search with `403 participants_unavailable`.
3. `availability/load.py` reads everyone's facts in seven queries, `resolver.person_facts` resolves each person, and `search.find_windows` returns the windows, the outcome, who is Unknown where it matters and where.
4. The response carries windows, names and outcomes only.

The web page `/find` keeps the whole search in its address and is rendered on the server for that address. Since Task 037b the controls (`app/find/controls.tsx`, inside `live.tsx`) run in the browser and change the address as you pick, 400 ms after the last change, so the server renders the new result; a plain submit button keeps the form working without JavaScript. `lib/find.ts` parses the address and calls the API with `lanes_day` for the chosen day, `lib/find-days.ts` splits the result into local days, the day strip and that day's ribbons, and `app/find/day-view.tsx` draws the ribbons, the day's times with Share (`share-sheet.tsx`) and the folded, sortable list of every time.

## API and domain

Use REST with OpenAPI-generated TypeScript types. Validate identifiers, dates, durations, and choices at the boundary. Treat selections as untrusted and authorize resolved identities without dropping anyone. Distinguish no possible qualifying window, insufficient information, results alongside incomplete coverage, and failed authorization. Before the affected API contract, define server authorization evaluation and response ordering for in-flight operations. Once loss or downgrade is known, clear affected protected data and invalidate affected discovery results on denial. Older responses must not restore cleared information. Verify that invitation validity and limits hold during concurrent acceptance and that retries create no duplicate state.

Concepts include identity and profile, mutual friendship, invitations, private groups and memberships, privacy settings, semesters, recurring classes, date-specific exceptions and holidays, personal busy blocks, exam schedules, search preferences, shared results, notification preferences, and reviewed imports. Final tables, constraints, indexes, API contracts, exact dependency versions, and deployment configuration belong to later implementation tasks.

## Availability correctness

1. Resolve and authorize the selected identities, then deduplicate them. The search selection includes the requester by default and supports explicit deselection.
2. Resolve each person's applicable confirmed schedule coverage. Unfinished availability-affecting changes invalidate affected readiness, independently for regular and exam schedules. Allow atomic save and explicit confirmation for a validated revision. Count valid known-busy evidence throughout, including in incomplete coverage. Within confirmed coverage, absence of applicable busy evidence establishes Free. Otherwise use Unknown.
3. Apply semester bounds, cancellations and personal academic holidays to regular classes. Apply the separate exam schedule during its applicable period. Incomplete exam coverage cannot establish Free. Apply private busy blocks in either mode.
4. A common interval is Free only where every selected person is Free. It is unavailable wherever anyone is Busy, otherwise it is Unknown. Preserve the full selection. For explanations only, determine whether uncertain spans could support a qualifying window at the requested minimum duration.
5. Clip by date range and optional time filters. Return exact maximal continuous all-participant free windows meeting the minimum duration, including across midnight when the entire interval meets coverage and search constraints. Sort using the selected permitted order.

Use half-open intervals `[start, end)`, IANA timezone identifiers, and local weekday and time for recurring academic rules. Default to `Asia/Kolkata` for Indian universities. Give date-specific commitments unambiguous representations, compare on a common timeline, and display in the requester's chosen timezone. Resolve timezone storage semantics before modelling academic schedules, including relevant boundary and daylight-saving policies in the [decision register](DECISIONS.md). Availability is calculated dynamically from schedule facts on each request (086).

Free Right Now uses the same schedule resolver and is limited to authorized mutual friends. Free-until is the first instant continuous confirmed Free ends. Calculate remaining duration from the observation timestamp and distinguish a coverage endpoint from a commitment. Refresh while visible and remove the current Free claim at its endpoint if revalidation has not succeeded. Distinguish transient refresh failure from definitive loss of access. `GET /api/v1/availability/now` (097) returns the friends known free, their free-until and the next time anyone's status changes; Home refreshes at that time, at most every 5 minutes while visible and with backoff after failures (098), and hides the list after 10 minutes without a successful refresh (099). WebSockets require a separate technical decision.

Product notifications are in-app only. `app/notifications/service.notify` writes a row in the same transaction as the friendship or group change that causes it, after the recipient's preference and a block check (103). Rows hold references, and every read renders them against current state with the pure rules in `app/notifications/rules.py`, so a block, a deleted account or a lost membership never shows through an old notification (104). Sharing builds text in the browser from confirmed windows only, with names opt-in and nothing sent to the server (101).

## Verification and security

Exercise the interval engine independently of UI and persistence. Cover touching boundaries, exact duration and just-short results, duplicate identities, incomplete coverage, ready empty schedules, cancellations, semester boundaries, holidays, private busy blocks, exam replacement, and timezone conversion. Integration tests should cover relationship and privacy access, unauthorized reads, and membership changes. Browser tests should cover the manual entry and discovery flows, including accessible error and Unknown states.

Use pytest for backend tests, Vitest for frontend unit tests, Playwright for end-to-end tests, Ruff for Python lint and formatting, ESLint and Prettier for frontend quality, appropriate Python and TypeScript type checks, and GitHub Actions for CI. Keep application-data permissions explicit, redact sensitive fields from logs, and separate local and production secrets.

## Development and deployment

| Area | Reported environment |
| --- | --- |
| Workstation | Windows, PowerShell, VS Code, 16 GB RAM |
| Repository | `D:\Projects\SlotSync` |
| Containers | Docker Desktop with WSL2, Docker virtual disk storage relocated to D: |
| JavaScript | Node.js 26.13.1 and npm 11.20.0 |
| Python | Python 3.13.0 available, Python 3.15 is the system default, uv 0.11.21 available |
| Local services | Local Supabase runs through Supabase CLI 3.5.0 (Scoop, `D:\Projects\Tools\scoop`). Its images use about 3.9 GB of Docker storage on D:, and the running stack uses about 550 MiB of RAM. Free space on C: is limited. |

Use a monorepo with `apps/web` and `services/api`, Node.js 26 LTS with npm, and Python 3.13 explicitly selected through uv. Use Docker for local Supabase and account for container disk and memory use. The installed versions describe the workstation. Runtime support and dependency pins are implementation decisions.

Use zero-cost tiers wherever practical. Web and API hosting providers, file storage, and deployment configuration remain open. Before public release, verify production builds, environment isolation, migrations, and a deployed smoke test.
