# Roadmap

The sequence below is proposed. Each milestone needs a bounded implementation plan and approval. Resolve open decisions when they affect the milestone.

| Milestone | Depends on | Acceptance gate |
| --- | --- | --- |
| 0. Documentation foundation | Approved documentation plan | Project scope, decision status, architecture rationale, and contribution workflow agree. |
| 1. Walking skeleton | 0 | Run a minimal Next.js frontend and FastAPI backend. Add a backend health endpoint and a frontend page that fetches and displays its status. Document reproducible PowerShell commands and run relevant automated checks for the backend endpoint, frontend integration, lint, types, and build. |
| 2. Visual exploration and design system | 1 | Explore key screens in Google Stitch after the skeleton works. Establish tokens, accessible components, and responsive layouts before substantial product UI work. Implement the design system incrementally alongside functional slices. |
| 3. Identity and relationship access | 2 | Verify sign-in and profile flows, mutual friendships, and private groups. Resolve invitation lifecycle before implementing it. Test access and apply the accepted privacy order before exposing relationship data. |
| 4. Manual academic schedules | 3 | Resolve timezone policy before academic schedule data modelling. Implement semesters, grid and individual entry, overlap validation, and private busy blocks. Resolve timetable readiness and demonstrate ready empty versus Unknown coverage. |
| 5. Reliable common availability | 3, 4 | Resolve requester inclusion. Authorize and deduplicate selected people, test all-participant interval intersection and duration filters, and explain no overlap versus Unknown in the results and dashboard. Propose including basic class cancellations before the first reliable public release. |
| 6. Expanded discovery | 5 | Deliver calendar/week results, holiday flows, exam mode and approved sharing formats in separate increments. Resolve exam readiness, holiday permissions, and public disclosure before releasing the corresponding flows. |
| 7. Input automation and polish | 4, 5 | Proposed OCR milestone. Require working manual entry and validation before OCR. Reuse the validated editor for reviewed extraction and calendar imports. Scope notifications separately. |

Before merging affected work, review the diff and run relevant lint, formatting, type checks, tests, and builds. Verify migration changes against a clean database and supported existing data. Check authorization regressions, secret handling, keyboard access, and loading, error, empty, and Unknown states. Before public release, verify the approved deployment setup with a deployed smoke test.
