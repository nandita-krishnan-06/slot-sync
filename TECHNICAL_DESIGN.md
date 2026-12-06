# Technical design

## Components and trust boundaries

Next.js App Router with React and TypeScript owns presentation and interaction. Use Tailwind CSS, shadcn/ui as a component foundation, and Lucide icons for responsive web interfaces. Supabase Auth handles identity and sign-in with Google OAuth and email/password. FastAPI validates authentication tokens server-side and owns business logic and authorization. PostgreSQL is the authoritative application database. Organise FastAPI as a modular monolith with clear boundaries for relationships, schedules, availability, and sharing.

Check token signature, issuer, audience, and expiry. Derive actor identity from the validated token. Authorize each resource access before reading or returning data, including reads used for search and sharing. Shape responses to the viewer's effective permissions. Keep private busy-block details inside the owner's authorized flow and internal calculation. A public results link authorizes only its approved result disclosure.

Use SQLAlchemy and Supabase-hosted PostgreSQL in production. Alembic is the sole migration authority for application-owned schemas. Use separate migration credentials and minimally privileged runtime credentials. Disable unnecessary direct application-data APIs. Keep privileged credentials on the server. Supabase Auth retains ownership of its managed schema.

## API and domain

Use REST with OpenAPI-generated TypeScript types. Validate identifiers, dates, durations, and choices at the boundary. Use consistent errors and distinguish incomplete schedule coverage from no confirmed overlap. Treat client-supplied selections as untrusted and authorize the resolved identities.

Concepts include identity and profile, mutual friendship, invitations, private groups and memberships, privacy settings, semesters, recurring classes, date-specific exceptions and holidays, personal busy blocks, exam schedules, search preferences, shared results, notification preferences, and reviewed imports. Final tables, constraints, indexes, API contracts, exact dependency versions, and deployment configuration belong to later implementation tasks.

## Availability correctness

1. Resolve and authorize the selected identities, then deduplicate them. Apply the eventual requester inclusion policy explicitly.
2. Resolve schedule coverage for each person and requested date. Track Free, Busy, and Unknown. An empty schedule can support Free only when readiness establishes coverage.
3. Apply the semester's date bounds, exceptions, and holidays to recurring classes. In exam mode use the separate exam schedule. Apply private busy blocks in either mode.
4. Intersect the known-free intervals of **every** selected participant. Unknown rules out confirmation on the affected interval. Preserve the full selection for reporting.
5. Clip by date range and preferred daily windows. Merge adjacent free intervals only where the full selection is known free continuously, then enforce minimum continuous duration. Sort using the selected permitted order.

Use half-open intervals [start, end) and store recurring academic rules as local weekday and time. Propose dynamic calculation over schedule facts and timezone-aware resolution for actual dates. Resolve the cross-timezone policy, including search-day boundaries and display timezone, before modelling academic schedules.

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
| Local services | Local Supabase has yet to be initialised. Free space on C: is limited. |

Use a monorepo with `apps/web` and `services/api`, Node.js 26 LTS with npm, and Python 3.13 explicitly selected through uv. Use Docker for local Supabase and account for container disk and memory use. The installed versions describe the workstation. Runtime support and dependency pins are implementation decisions.

Use zero-cost tiers wherever practical. Web and API hosting providers, file storage, and deployment configuration remain open. Before public release, verify production builds, environment isolation, migrations, and a deployed smoke test.
