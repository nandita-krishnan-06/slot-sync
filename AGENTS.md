# Working on SlotSync

## Before editing

- Read [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md), [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md), and the relevant entries in [DECISIONS.md](DECISIONS.md). Use the original handover for historical context.
- Inspect the working tree and preserve existing user changes. For substantial implementation, present a bounded plan with scope, rationale, dependencies, acceptance criteria, and verification commands. Wait for explicit approval before editing. Ask for a decision when an open question blocks the approved work.
- Work in small, reviewable changes. Use a feature branch when authorised. Commit and push only on request.

## During implementation

- Keep discovery person-centric and enforce the product exclusions from the specification. Deduplicate selected identities, keep every selected participant in the calculation, and require known free time for each throughout every returned interval.
- Enforce relationship, ownership, and privacy checks in FastAPI. Test denial paths and ensure personal busy-block details stay private in API responses, sharing, logs, and errors. Keep secrets out of source and browser bundles. Use synthetic fixtures.
- Keep modules cohesive, validate inputs at boundaries, and preserve existing caller behaviour. Avoid unnecessary abstraction and overengineering. Defer open schema, API, dependency, and deployment choices to their approved tasks.
- Build responsive, keyboard-accessible flows with semantic controls, visible focus, readable contrast, and actionable loading, empty, error, and incomplete-data states. Convey availability without relying on colour alone.
- Cover scheduling edge cases with domain tests and enforce authorization with integration tests. Verify affected lint, formatting, type checks, tests, builds, and migration checks once those tools exist.

## Before handing back

For each small implementation increment, explain consequential decisions and trade-offs. When introducing a subsystem, explain the relevant fundamentals, important generated files, and how requests flow. Point out the code the owner should inspect. Provide practical verification commands and explain what each establishes.

Run applicable automated checks yourself after implementation and report actual results. Ask the owner to intervene only when execution is blocked or a check requires human verification.

Review the diff against the approved scope and report changed files, verification and outcomes, assumptions, unresolved issues, and checks that could not run.
