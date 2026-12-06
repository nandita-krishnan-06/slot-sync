# Decision register

**Accepted** records confirmed scope or direction. **Proposed** records a candidate awaiting approval. **Open** records a question awaiting resolution. **Superseded** records a retired requirement from the historical handover.

| ID | Status | Decision and rationale |
| --- | --- | --- |
| 001 | Accepted | Build a web-first, production-minded portfolio project for college students across Indian universities. Deliver incrementally to learn and demonstrate full-stack engineering. Google Stitch may support visual exploration. |
| 002 | Accepted | Make discovery person-centric. Friend discovery uses unique username search, personal invitation links, and QR codes. Mutual friendships and private group membership provide access relationships. Groups simplify selection, and overlapping selections are deduplicated. |
| 003 | Accepted | Require every selected participant to be known Free throughout a returned interval. Unknown prevents confirmation where it applies and never removes a participant. |
| 004 | Superseded | Retire minimum participant counts, partial-attendance results, and sort by participant count. Replaced by 003. |
| 005 | Superseded | Retire readiness-based omission from whole-group searches and exclusion of Unknown members from calculations. Replaced by 003. |
| 006 | Accepted | Offer availability-only and full academic timetable visibility, with full visibility as the global default, per-friend and per-group controls, and private personal busy-block details. Enforce permissions in FastAPI. |
| 007 | Accepted | Support semester-based weekly timetables, manual entry, date-specific exceptions, holidays, private busy blocks, and exam schedule replacement. Preserve the dashboard, sharing, reviewed imports, and custom notification preferences. |
| 008 | Accepted | Keep meeting management, in-app coordination, and social networking outside product scope. |
| 009 | Accepted | Next.js/TypeScript, Python/FastAPI, PostgreSQL, modular monolith, and Supabase Auth. Use Google OAuth and email/password with unrestricted registration. PostgreSQL owns application data and FastAPI owns application logic. |
| 010 | Superseded | Retire the handover's candidate-only framing of the core stack and Supabase Auth. Replaced by 009. |
| 011 | Accepted | Use a monorepo with `apps/web` and `services/api`, Python 3.13 with uv, and the Node.js 26 LTS line with npm. Use REST with OpenAPI-generated TypeScript types to coordinate the two components. |
| 012 | Accepted | Use SQLAlchemy, Alembic as the sole application migration authority, Supabase-hosted production PostgreSQL, and local Supabase via Docker. Disable unnecessary direct application-data APIs and use minimally privileged runtime credentials. |
| 013 | Accepted | Use pytest, Vitest, Playwright, Ruff, ESLint, Prettier, appropriate type checks, and GitHub Actions for repeatable verification. |
| 014 | Proposed | Calculate availability dynamically from schedule facts with timezone-aware resolution. Represent readiness separately from timetable contents. Default to earliest-first sorting. |
| 015 | Proposed | Include basic class cancellations before the first reliable public release because recurring schedules alone can misstate availability. |
| 016 | Accepted | Verify mutual friendship or shared group membership first. Apply an explicit per-person override first for an authorized viewer. Otherwise use the most restrictive effective visibility across shared groups, with each unconfigured group inheriting the owner's global default. Mutual friends without shared groups use the global default. Apply the same permission across screens and API endpoints. Personal overrides grant no relationship, and personal busy-block details stay private. |
| 017 | Accepted | Use half-open intervals [start, end) and store recurring academic schedules as local weekday and local time. |
| 018 | Open | Decide whether searches include the requester automatically and what counts as timetable or exam readiness for each date. |
| 019 | Open | Resolve invitation lifecycle, including sign-in, expiry, reuse and revocation, exceptional group ownership privileges, and group holiday permissions. |
| 020 | Open | Resolve the timezone policy before academic schedule data modelling. Define cross-timezone search behaviour, including which timezone governs dates, preferred windows and display, and how timezone changes affect schedules. |
| 021 | Open | Define public sharing disclosure rules, expiry choices, and revocation. Link holders can access the permitted result during its lifetime, and the creator chooses expiry. |
| 022 | Proposed | Evaluate public-link expiry choices of 1 hour, 24 hours, 7 days, and 30 days, and creator revocation. |
| 023 | Open | Choose web and API hosting providers, file storage, and deployment configuration while targeting zero-cost tiers wherever practical. Defer dependency pins, database schema, and API contracts to implementation. |
| 024 | Open | Decide academic calendar entry identification, notification triggers and channels, and OCR implementation and release timing. |
| 025 | Proposed | Evaluate `.ics` with preview and selection, PNG/JPG/PDF for extraction uploads, and in-app notifications first. |
| 026 | Accepted | Use Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui as a component foundation, and Lucide icons. Build responsive, mobile-friendly web flows from the start. Native mobile is outside initial implementation. |
| 027 | Accepted | Implement and validate manual timetable entry before OCR so extraction can use the same verified editing workflow. Exact OCR release timing remains open, and roadmap placement is proposed. |
