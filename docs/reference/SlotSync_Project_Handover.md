# SlotSync: Project Handover

**Prepared:** 5 December 2026\
**Purpose:** Transfer the project context into another ChatGPT account
and continue product development step by step.

------------------------------------------------------------------------

## 1. Instructions for the new ChatGPT conversation

You are helping me build **SlotSync**, a production-minded, web-first
application for college students across Indian universities.

Treat this document as the current project source of truth. Before
proposing changes, read the product boundaries and decisions carefully.

Work incrementally: 1. Confirm your understanding of the product and
identify contradictions or genuinely unresolved decisions. 2. Do not
reopen decisions already made unless there is a concrete technical or
product reason. 3. Resolve the few remaining decisions using explicit
recommendations. Label assumptions as proposed, not confirmed. 4. Help
me set up the repository and development environment. 5. Use Google
Stitch for visual design exploration if useful, and Codex for
implementation. 6. Build one small, testable feature at a time. Do not
generate the entire application in one prompt. 7. Explain important
engineering choices so I learn full-stack development rather than merely
receiving generated code. 8. Prioritise security, correctness,
maintainability, accessibility, testing and a coherent visual system
over speed or flashy demos. 9. Be direct and critical. Do not
reflexively praise ideas or agree with assumptions. Clearly separate
confirmed facts, recommendations and uncertainty. 10. Do not use em
dashes in responses. Prefer Hinglish unless I ask otherwise.

The first task in the new conversation is to acknowledge the handover,
summarise SlotSync accurately, and identify the next single step. Do not
start coding immediately.

------------------------------------------------------------------------

## 2. Product definition

### Product name

**SlotSync**

### Core problem

Students often need to figure out when a group of people are
simultaneously free. Their academic timetables are fragmented across
screenshots, PDFs, calendar entries and manually maintained schedules.

### Product promise

**"Find when we're all, or enough of us, free at the same time."**

SlotSync helps users discover common free time using academic timetables
and personal availability constraints. Users then make plans outside
SlotSync.

### What SlotSync is

-   A timetable-aware availability discovery tool.
-   A personal availability dashboard across groups.
-   A way to find common free slots within one group, a selected subset,
    or across groups.
-   A tool for sharing proposed availability results.

### What SlotSync is not

Do not turn it into a meeting-management or collaboration platform.

Explicitly out of scope: - Creating or confirming meetings. - RSVPs or
attendance tracking. - Voting on proposed times. - Meeting rescheduling
or cancellation workflows. - Recurring meeting management. - Group chat
or comments. - In-app meeting coordination.

The user wants people to plan on their own, outside the app. SlotSync
only helps them see availability.

------------------------------------------------------------------------

## 3. Audience and platform

-   Audience: college students across multiple Indian universities, not
    limited to one institution.
-   Groups are private and invitation-only.
-   Initial build target: **web-first**.
-   Mobile experience may follow later. Do not attempt simultaneous web
    and mobile development at the start.
-   A major objective is to learn and demonstrate genuine full-stack
    engineering. Avoid hiding all business logic behind no-code
    abstractions or backend-as-a-service features.

------------------------------------------------------------------------

## 4. Confirmed product decisions

The following decisions were made through multiple rounds of product
discovery.

### 4.1 Accounts and groups

-   Users can belong to multiple groups.
-   Groups are private and invitation-only.
-   A group is created with a name, then an invitation link is generated
    immediately.
-   All members can see the complete member list.
-   Group members have equal everyday permissions.
-   The group creator may need a narrowly scoped technical ownership
    capability for exceptional actions such as deleting a group. This is
    not a confirmed product permission model.
-   A member can browse a group before completing their timetable.
-   A member with an incomplete timetable is not counted as available in
    calculations.
-   Once their timetable is ready, a new member is automatically
    included in future whole-group searches.
-   Leaving a group removes their access to that group but does not
    delete their personal timetable.
-   New members do not alter any existing plans because SlotSync does
    not store meetings.

### 4.2 Timetable input and structure

Users should eventually be able to add timetables through: - Manual
entry. - Image/PDF upload with extraction. - Calendar import.

Manual entry should support both: - A weekly timetable grid. -
Individual class entries.

Initial upload formats proposed: PNG, JPG and PDF.

For OCR/image extraction: - Extract timetable data. - Show a preview. -
Let the user correct extraction errors. - Save only after user review. -
Flag class overlaps and require resolution before saving or activating
the timetable.

Calendar import: - Import academic classes only. - The exact mechanism
for identifying academic classes is unresolved. - A sensible initial
approach is `.ics` import with a preview and user selection, rather than
immediately building broad Google Calendar OAuth integration.

### 4.3 Semesters and recurring schedules

-   One active semester at a time.
-   One weekly recurring timetable per semester.
-   No alternate Week A / Week B schedules.
-   Users can copy a previous semester's timetable, edit it, and
    activate the new semester.
-   Semester end automatically archives the old semester.
-   Weekly timetable rules should be stored as local weekdays and local
    times, not as recurring UTC timestamps.
-   Subject and classroom/location are timetable fields.

### 4.4 Exceptions, holidays and personal busy time

-   Date-specific exceptions are supported.
-   A one-day class cancellation can be recorded without changing the
    recurring weekly timetable.
-   Holidays should eventually support:
    -   Manual entry.
    -   Group-added holidays.
    -   Imported holiday calendars.
-   Permissions for group holidays are unresolved because all group
    members have equal everyday permissions.
-   Personal busy blocks are private to the user and affect only that
    user's availability.
-   Do not expose personal busy-block details to group members.

### 4.5 Availability search

Search should support: - A single day. - A week. - A custom date
range. - A minimum continuous duration. - An exact minimum number of
available participants. - User-selectable sorting.

All seven days are included by default.

Users can set preferred daily availability windows. These are search
filters, not automatic busy commitments.

Availability states: - **Free** - **Busy** - **Unknown**

Unknown must never be counted as Free.

Results: - Show common free slots. - Show the names of members who are
free in each slot. - Keep unknown/incomplete members distinguishable. -
Provide both a chronological list and a calendar/week view. - Allow
users to search the whole group or a custom subset. - Support
availability searches across multiple groups, including selected people
from different groups.

Sorting options discussed: - Earliest slot. - Most members free. -
Longest slot.

The user should be able to change sorting. Recommended default: earliest
slot first. This default is a recommendation, not a confirmed decision.

### 4.6 Availability calculation rules

-   Use half-open intervals: `[start, end)`.
-   A class ending at 11:00 does not conflict with a class beginning at
    11:00.
-   Do not merge adjacent intervals unless the same selected
    participants remain free across the entire merged duration.
-   Unknown members are excluded from availability counts.
-   Date-specific exceptions and holidays must be applied to recurring
    schedules before calculating availability.
-   Personal busy blocks affect the individual user's availability.
-   Daily preferred windows filter results; they do not create busy
    commitments.
-   Explain empty results. Distinguish no common overlap from unreliable
    results caused by incomplete timetables.

### 4.7 Exam mode

-   Exam mode uses a separate exam schedule.
-   When exam mode is selected, the exam schedule completely replaces
    the normal class timetable for that search.
-   Do not overlay exam entries on top of the normal weekly timetable.
-   The purpose is to compare exam schedules and find common study gaps.

### 4.8 Privacy

-   Full timetable details, including subjects and classrooms, are
    visible to group members by default.
-   Global privacy defaults with per-group overrides were also selected.
-   Therefore, support privacy controls such as availability-only or
    permitted-detail visibility, with full timetable visibility as the
    default.
-   Privacy must be enforced by backend authorization, not merely by
    hiding UI elements.
-   Personal busy blocks remain private.

### 4.9 Sharing

Availability results can be shared as: - Plain text. - Image. -
Shareable link.

One-click WhatsApp sharing of proposed slots was selected as a
differentiating feature. This means sharing availability results, not
creating meetings.

Shared-link access: - Anyone with the link can access it. - The user
chooses an expiry. - Suggested expiry choices: 1 hour, 24 hours, 7 days,
30 days. These durations are proposed defaults, not confirmed. - Link
revocation should be supported, but this was a recommendation and has
not yet been explicitly confirmed. - Avoid exposing more personal
timetable information than the share requires.

### 4.10 Notifications

-   Notification preferences should be customisable.
-   In-app notifications are a sensible initial implementation.
-   Exact triggers and whether email/push notifications are required
    remain unresolved.

### 4.11 Differentiating feature set

The user selected these as important differentiators: 1. Timetable image
recognition and automatic extraction. 2. Common availability across
multiple groups. 3. Semester-wise timetable management. 4. One-click
WhatsApp sharing of proposed slots. 5. Personal availability dashboard
across all groups. 6. Exam timetable mode.

------------------------------------------------------------------------

## 5. Decisions still open or needing a proposed default

Do not pretend these have already been decided. Recommend a practical
default and explain trade-offs.

  -----------------------------------------------------------------------
  Topic                   Current status          Suggested default to
                                                  evaluate
  ----------------------- ----------------------- -----------------------
  Invitation link joining Registration            Require sign-in before
                          requirement not         joining; validate
                          explicitly confirmed    invitation token
                                                  server-side

  Shared-link expiry      User chooses expiry;    1 hour, 24 hours, 7
  options                 exact choices           days, 30 days
                          unresolved              

  Shared-link revocation  Recommended, not        Allow creator to revoke
                          confirmed               at any time

  Default result sort     User-selectable sorting Earliest first
                          confirmed               

  Group holiday           Conflicts with equal    Any member can
  permissions             member permissions      suggest/add; record
                                                  actor and timestamp;
                                                  notify group

  Calendar import         Academic classes only;  Start with `.ics`
                          exact mechanism         upload, preview and
                          unresolved              selection

  Timezone policy         Not finalised           Store an IANA timezone
                                                  per user; recurring
                                                  rules as local
                                                  weekday/time; convert
                                                  only when comparing
                                                  actual dates

  Group creator           Equal everyday          No elevated routine
  privileges              permissions selected    permissions; narrow
                                                  owner-only destructive
                                                  actions if technically
                                                  necessary

  Notifications           Custom preferences      In-app first; defer
                          selected                email/push until there
                                                  is a clear need

  OCR release timing      OCR is a selected       Build manual timetable
                          differentiator          and validation flow
                                                  first; add OCR after
                                                  the data model and
                                                  editing UI are reliable
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 6. Product scope and release strategy

Do not build every feature in one giant implementation pass.

### Suggested Release 1: reliable core

-   Authentication.
-   User profile and timezone.
-   Group creation and invitation.
-   Group membership and access control.
-   Semester creation and activation.
-   Manual timetable entry, grid and individual-entry modes.
-   Timetable validation and overlap prevention.
-   Personal busy blocks.
-   Availability calculation engine.
-   Exact minimum participant threshold.
-   Date range and duration filters.
-   Results list.
-   Personal dashboard.
-   Basic privacy enforcement.
-   Unit and integration tests.

### Suggested Release 2: stronger discovery experience

-   Week/calendar result view.
-   Cross-group availability.
-   Selected-member search across groups.
-   Timetable exceptions and holidays.
-   Exam timetable mode.
-   Sharing as text and WhatsApp share intent.
-   Shareable links with expiry and revocation.

### Suggested Release 3: input automation and polish

-   Timetable image/PDF upload.
-   OCR extraction and correction workflow.
-   `.ics` calendar import.
-   Image export.
-   Notification enhancements.
-   Mobile-responsive refinements and, later, a dedicated mobile app if
    justified.

These are recommendations for sequencing, not a reduction in the
intended product vision. Cross-group search and OCR remain important
product differentiators.

------------------------------------------------------------------------

## 7. Technical direction

### Proposed stack

-   Frontend: Next.js + TypeScript.
-   Backend: Python + FastAPI.
-   Database: PostgreSQL.
-   Authentication: Supabase Auth is a candidate.
-   File storage: Supabase Storage is a candidate.
-   Backend ORM: SQLAlchemy.
-   Migrations: Alembic, if SQLAlchemy owns schema migrations.
-   Frontend tests: Vitest and Playwright.
-   Backend tests: pytest.
-   Code quality: ESLint/Prettier for frontend; Ruff and optionally mypy
    for backend.
-   CI: GitHub Actions.

This stack is a proposed direction, not a final architecture approval.
Compare the operational complexity and learning value before locking it
in.

### Architectural principles

-   Start as a modular monolith, not microservices.
-   Keep business logic in the FastAPI backend.
-   Keep UI and presentation logic in Next.js.
-   PostgreSQL is the source of truth.
-   Use migrations from the beginning.
-   Define API contracts and shared types carefully.
-   Do not add Redis, Kubernetes, vector databases or event streaming
    without a demonstrated need.
-   Do not expose privileged service-role secrets in browser code.
-   Verify authentication tokens server-side.
-   Enforce group membership and privacy permissions in backend
    endpoints.
-   If using Supabase service-role credentials from FastAPI, remember
    that they bypass Row Level Security. Add explicit backend
    authorization and never expose the service-role key to the client.
-   Decide on one authoritative migration workflow. Avoid competing
    Supabase CLI and Alembic migration histories.

### Candidate repository structure

``` text
slotsync/
├── AGENTS.md
├── README.md
├── PRODUCT_DESIGN.md
├── TECHNICAL_DESIGN.md
├── DECISIONS.md
├── ROADMAP.md
├── CODEX_START_HERE.md
├── docs/
│   ├── requirements/
│   ├── architecture/
│   ├── api/
│   ├── database/
│   ├── design-system/
│   └── testing/
├── apps/
│   └── web/
├── services/
│   └── api/
├── packages/
│   └── shared-types/
├── infra/
│   ├── docker/
│   └── deployment/
└── .agents/
    └── skills/
        ├── product-design-review/
        ├── frontend-quality/
        ├── backend-engineering/
        └── test-and-review/
```

The exact structure should be finalised after the architecture decision.
Do not create empty folders just to make the repository look
sophisticated.

------------------------------------------------------------------------

## 8. Data model concepts to investigate

Likely entities: - User profile (identity may be anchored to the
authentication provider's user ID). - Group. - Group membership. -
Invitation token. - Semester. - Timetable entry. - Timetable
exception. - Personal busy block. - Exam schedule and exam entry. -
Group holiday. - Availability preferences. - Shared availability link. -
Notification preferences. - Audit event. - Timetable upload and
extraction result.

Do not blindly implement this list. Review normalisation, constraints,
indexes, ownership and lifecycle before choosing the final schema.

### Timezone and schedule storage

-   Store a user IANA timezone, such as `Asia/Kolkata`.
-   Store recurring timetable rules as weekday + local start/end time.
-   Store date-specific exceptions against a local calendar date and
    timezone context.
-   Do not model recurring weekly classes as a set of UTC timestamps.
-   For actual date searches, resolve local schedule rules into
    date-specific intervals, accounting for timezone rules.
-   Define how groups handle members in different timezones. Display
    local times clearly and avoid silently comparing ambiguous
    wall-clock values.

------------------------------------------------------------------------

## 9. Availability engine: correctness requirements

Treat the availability engine as a core domain module with tests
independent of the UI.

Inputs should include: - Selected users. - Search date range. - Exact
minimum participant count. - Minimum continuous duration. - Optional
daily preferred-time windows. - Selected schedule mode: normal or
exam. - Each user's recurring timetable. - Date-specific exceptions and
holidays. - Private busy blocks for the relevant user.

Expected behaviour: 1. Resolve each user's schedule for each date. 2.
Apply semester active dates and schedule mode. 3. Apply date-specific
cancellations/changes and holidays. 4. Apply personal busy blocks
privately. 5. Calculate free intervals. 6. Exclude unknown/incomplete
members from free counts. 7. Find intervals where at least the requested
number of selected members are free simultaneously. 8. Preserve the
identities of the free members for each returned interval. 9. Apply
minimum duration and preferred-time filters. 10. Sort according to the
selected sort method.

Test boundary cases: - A class ends exactly when another begins. - Two
adjacent free intervals have different available-member sets. - One
member has an incomplete timetable. - A class is cancelled for one
day. - A holiday removes normal classes. - A personal busy block affects
only its owner. - A semester begins or ends during the search range. - A
user changes timezone. - An exam schedule replaces the normal
schedule. - The number of free people is exactly equal to the
threshold. - A slot is one minute shorter than the requested minimum
duration. - Two members have different timezones.

------------------------------------------------------------------------

## 10. Design quality: avoiding a generic AI-generated look

Google Stitch can be used for design exploration and screen concepts. It
should not be treated as the production source of truth for application
code.

Suggested workflow: 1. Define the design system before generating many
screens. 2. Use Stitch to explore a small set of key screens. 3. Select
and refine one coherent visual direction. 4. Extract design tokens,
spacing, typography, colours and component behaviour. 5. Implement the
design system in the actual Next.js codebase. 6. Compare browser
screenshots against the approved designs. 7. Iterate on real data
states, not only polished empty mockups.

Start with: - Dashboard. - Group availability search/results. -
Timetable editor. - Group page.

Visual standards: - A consistent spacing and typography scale. -
Deliberate colour palette and restrained use of gradients. - Strong
hierarchy and readable data density. - Consistent buttons, forms,
tables, cards and navigation. - Responsive behaviour. - Semantic HTML
and keyboard accessibility. - Realistic sample data for development,
clearly separated from production data. - Loading, empty, error, success
and incomplete-timetable states. - Clear validation and actionable error
messages. - No decorative glassmorphism, random gradients or oversized
cards without a product reason. - Avoid generic dashboard templates that
could belong to any SaaS product.

------------------------------------------------------------------------

## 11. Codex workflow and quality controls

Use Codex as an engineering collaborator, not as a one-shot app
generator.

### Working loop

1.  Create a Git repository.
2.  Add project documentation and `AGENTS.md`.
3.  Ask Codex to inspect the repo and produce a plan before coding.
4.  Implement one bounded feature.
5.  Review the diff.
6.  Run tests, lint, type checks and build.
7.  Ask Codex for a critical review.
8.  Fix issues.
9.  Commit the working feature.
10. Repeat.

Use a separate Git branch for each meaningful feature or change. Keep
commits small and descriptive.

### Codex task prompt structure

Every substantial task should state: - Goal. - Relevant product
context. - In-scope paths. - Out-of-scope work. - Constraints and
invariants. - Acceptance criteria. - Required tests. - Commands to
run. - Expected report of files changed, decisions made and unresolved
issues.

### Custom Codex skills worth creating

Keep skills focused and short. Candidate skills: 1. **Product design
reviewer:** Checks proposed work against SlotSync's actual product
boundaries and decisions. 2. **Frontend quality:** Enforces
design-system consistency, accessibility, responsive behaviour and
complete UI states. 3. **Backend engineering:** Reviews API boundaries,
data integrity, authorization, privacy, migrations and error handling.
4. **Test and release reviewer:** Checks acceptance criteria, edge
cases, tests, CI and release readiness.

Do not create skills merely for decoration. Each should contain reusable
rules and a clear trigger.

### Minimum engineering quality gate

Before merging a feature: - Frontend lint passes. - TypeScript
type-check passes. - Frontend tests pass. - Backend lint passes. -
Backend tests pass. - Database migrations apply cleanly. - Production
build succeeds. - Authorization tests cover access boundaries. - No
secrets are committed. - Errors and empty states are handled. - Changes
are reviewed rather than accepted blindly.

------------------------------------------------------------------------

## 12. First implementation sequence

Recommended order: 1. Confirm the architecture and repository layout. 2.
Set up Git, frontend and backend skeletons. 3. Configure local
PostgreSQL and environment variables. 4. Add CI checks. 5. Implement
authentication and user profile. 6. Implement groups, invitations and
membership authorization. 7. Implement semesters. 8. Implement manual
timetable entry and validation. 9. Implement and thoroughly test the
availability engine. 10. Build the dashboard and availability results
UI. 11. Add exceptions, exam mode, cross-group search, sharing and OCR
in planned phases.

Do not begin with OCR. First establish a correct timetable data model
and manual editing workflow. OCR should populate that same model through
a review step, not create a separate timetable system.

------------------------------------------------------------------------

## 13. Important working preferences

-   Be factual and verify claims when they depend on current tools,
    frameworks or platform capabilities.
-   Do not guess and present guesses as facts.
-   Separate confirmed product decisions from proposed implementation
    choices.
-   Be honest about scope, trade-offs and complexity.
-   Prefer practical, maintainable solutions over trendy architecture.
-   Explain concepts when they help me understand the engineering work.
-   Give exact commands and file paths when guiding setup.
-   Avoid unnecessary feature expansion.
-   Do not reintroduce meeting-management functionality.
-   Do not generate a huge codebase without staged review.
-   The goal is a credible, production-minded application and genuine
    full-stack learning.

------------------------------------------------------------------------

## 14. Suggested opening message for the new account

After uploading this file, send:

> I am continuing my SlotSync project from another ChatGPT account. Read
> the attached Project Handover carefully and treat it as the current
> source of truth. First, summarise the product, its strict exclusions,
> the confirmed decisions and the unresolved decisions. Point out any
> contradictions you find, but do not reopen settled decisions without a
> concrete reason. Then recommend the single best next step. Do not
> start coding yet. We will build this step by step using Codex, and may
> use Google Stitch for visual design. I want to learn and demonstrate
> full-stack engineering, so explain important choices and challenge
> weak decisions.
