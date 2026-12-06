# SlotSync

SlotSync is a planned, web-first tool that helps college students across Indian universities find when specific people are simultaneously free. Students can select individual friends, people across groups, or a whole group, then make plans outside SlotSync. The project aims to demonstrate full-stack engineering through reliable scheduling, backend authorization, and accessible interfaces.

**Status:** Documentation foundation. Application implementation has yet to begin.

The accepted stack is Next.js App Router with React and TypeScript, Python with FastAPI, PostgreSQL, and Supabase Auth with Google OAuth and email/password. FastAPI owns application logic and authorization in a modular monolith.

## Documentation

| Document | Purpose |
| --- | --- |
| [Product design](PRODUCT_DESIGN.md) | Current product specification and user-facing behaviour |
| [Technical design](TECHNICAL_DESIGN.md) | Engineering boundaries, correctness rules, and development environment |
| [Decision register](DECISIONS.md) | Decision status, rationale, and open questions |
| [Roadmap](ROADMAP.md) | Milestones, dependencies, and acceptance gates |
| [Architecture ADR](docs/adr/0001-core-application-architecture.md) | Core architecture rationale and pending infrastructure choices |
| [Agent instructions](AGENTS.md) | Contributor workflow and engineering expectations |
| [Original handover](docs/reference/SlotSync_Project_Handover.md) | Historical reference only |

Use the current product specification and decision register for scope and approvals. The historical handover may contain superseded requirements.
