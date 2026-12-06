# ADR 0001: Core application architecture

**Status:** Accepted. Open deployment and implementation details are tracked in the decision register.

## Context

SlotSync needs a reliable interval engine, relationship-aware authorization, and a browser interface for editing schedules and searching for shared availability. It must remain practical to develop on a Windows workstation with limited storage and run within a zero-cost budget where practical.

## Decision

Use Next.js and TypeScript for the web app and FastAPI for the application backend. Keep application domains inside one modular backend. PostgreSQL owns application data and Supabase Auth supplies verified identities. FastAPI owns permissions and application behaviour.

Use a monorepo with `apps/web` and `services/api`, SQLAlchemy with Alembic as the sole application migration system, hosted PostgreSQL through Supabase, and local Supabase via Docker. Keep the migration authority limited to application-owned schemas.

## Alternatives considered

| Alternative | Trade-off |
| --- | --- |
| Next.js as the sole application runtime | Fewer runtime boundaries, with a different backend language and fewer opportunities to demonstrate the accepted frontend and backend split. A strong engineering portfolio is the primary objective, with full-stack learning integral to the project. |
| Browser access to application data via Supabase APIs | Removes some API plumbing and gives database policies responsibility for permissions across relationships, privacy, and sharing. Centralising those rules in FastAPI gives the application a single policy boundary. |
| Separate backend services | Enables independent scaling and deployment at the cost of coordination, cross-service data consistency, and more local infrastructure. |

## Rationale and trade-offs

The backend boundary makes scheduling and authorization testable independently of UI. PostgreSQL supports transactional changes across related records. Supabase Auth handles login flows while FastAPI retains resource authorization. The architecture introduces two application runtimes and requires coordinated API changes, token verification, and separate build checks. A single backend deployable favours simpler operations and requires deliberate module boundaries.

## Outstanding decisions

Choose web and API hosting providers, secret configuration, and file storage during their own tasks. Define API contracts and schema when implementing the relevant domain. See the [decision register](../../DECISIONS.md) for status.
