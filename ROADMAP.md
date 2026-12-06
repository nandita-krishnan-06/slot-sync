# Roadmap

The [PRD](PRODUCT_DESIGN.md) defines accepted release scope. The proposed sequence supports small, reviewable increments. Each implementation milestone needs a bounded plan and approval. Resolve open decisions before the affected design, schema, implementation, or validation.

| Milestone | Status | Depends on | Acceptance gate |
| --- | --- | --- | --- |
| 0. Documentation foundation | Complete | Approved documentation scope | Record scope, decision status, architecture and contributor workflow. |
| 1. Walking skeleton | Complete, merged through PR #1 | 0 | Verify the web and API health flow, CORS, keyboard use, backend outage and retry. |
| 2. Formal PRD | Complete | 1 | Record accepted scope, stable requirements, scenarios, and open decisions. |
| 3. Independent review and correction | Complete | 2 | Task 008 findings were addressed in Task 009. Task 010 verified the corrections and finalized PRD approval. |
| 4. Google Stitch design exploration | Planned | 3 | Explore PRD journeys A to D on desktop and mobile, including successful flows, failure and recovery. Evaluate relevant design and testing tooling and propose a visual direction for review. |
| 5. Design system and application shell | Planned | 4 | Establish tokens, custom components, accessible states and persistent responsive navigation. |
| 6. Database and authentication foundation | Planned | 5 | Verify both sign-in methods, server token validation, migration authority and credential boundaries using the approved stack. |
| 7. Profiles and onboarding | Planned | 5, 6 | Verify profile gating, university selection, onboarding progress, and access before timetable completion. |
| 8. Friendships and privacy | Planned | 7 | Verify mutual acceptance, friendship removal, blocking, owner writes, permitted reads and accessible privacy controls. |
| 9. Private groups and invitations | Planned | 8 | Verify roster denial, invitation concurrency, transfer and departure, and effective privacy across relationships. |
| 10. Regular timetable and readiness | Planned | 6, 7 | Resolve schedule schema decisions. Verify manual entry, grid and agenda, overlap rejection, semester archival, readiness invalidation and reconfirmation. |
| 11. Pure interval and availability engine | Planned | 10 | Test interval and coverage rules with synthetic fixtures, including exact intersections, Busy and Unknown, minimal duration and overnight windows. This engine work can precede implementation of all exception types. |
| 12. Schedule exceptions, private commitments and exams | Planned | 10, 11 | Verify cancellations, personal holidays, private blocks and independent exam replacement and readiness. Integrate these facts in the authoritative resolver. |
| 13. Common availability discovery | Planned | 8, 9, 11, 12 | Verify authorized search, full selection, list and calendar consistency, exact windows, coverage explanations and access-loss recovery. Expose reliable availability only after complete resolver integration. |
| 14. Free Right Now | Planned | 8, 12, 13 | Verify the shared resolver, mutual-friend eligibility, coverage bounds, transitions, refresh, stale states and access loss. |
| 15. Sharing and in-app notifications | Planned | 8, 9, 13, 14 | Verify text and WhatsApp disclosure, in-app preferences, protected notification opens and denial paths. |
| 16. MVP release validation | Planned | 5 through 15 | Review the full MVP scope and verify automated checks, accessibility, privacy, performance, student usability, cost and deployed smoke testing. Record whether each target was met. |
| 17. Post-MVP capabilities | Deferred | 10, 16 | Sequence OCR, academic import, semester copying, public snapshots, images, shared group holidays, additional alerts and channels, PWA capabilities and potential native mobile separately. |

Before merging affected work, review the diff and run relevant lint, formatting, type checks, tests, and builds. Verify migrations against a clean database and supported existing data. Check authorization regressions, secret handling, keyboard use, and loading, error, empty, stale and Unknown states.
