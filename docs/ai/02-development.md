# 02 — Development workflow & code style

Feature checklist: [add-feature.md](../development/add-feature.md).

## Code style

- Simplicity over premature abstraction. Early returns / negated guards; thin
  controllers; **one use case per file**; never an empty `catch`.
- `domain/` and `application/` depend on **ports**; adapters go in
  `infrastructure/`; Nest/Next are presentation only.
- SRP: split a file that mixes persistence, policy and transport mapping.
  OCP/ISP: extend via new use cases or adapters, keep port surfaces small.

## DRY and helpers

- Reuse the helper in the **owning** package. Do not add a second `sanitize*`,
  `formatDate` / timezone helper, theme mapper, portal style converter or
  capabilities checker in `apps/*` or another feature.
- Shared logic → `contracts`, `domain-kit` or the owning feature. UI primitives →
  `@osutourney/ui` (or a thin web wrapper). Tokens → `@osutourney/tokens`.
- Keep a helper local while it has one caller and no shared policy; extract when
  a second caller appears or it encodes a named domain rule.

## Validation

- Zod at HTTP, WS, job and form boundaries; DTOs in `packages/contracts`, types
  via `z.infer` (never a hand-written mirror interface).
- Env is parsed only in `config` (`load<Process>Env` / `loadPublicEnv`); packages receive what they need at boot (`configureAuth`, `configureSecrets`, `configureRealtime`).
- Closed enums render as `Select` in the web app, never free text.

## Mutations, jobs, concurrency

- Mutations write AuditLog and/or emit DomainEvent; side effects (WS, notify,
  jobs) run in observers, not controllers.
- Heavy work → `apps/worker` (BullMQ). Producers enqueue via `packages/queue`;
  workers write JobRun and stay idempotent (Redis lock + `processed_events`
  keyed by `event_id`). api/ws never consume queues.
- Hot reads may use `packages/coalesce` (singleflight). Editable rows use
  last-write-wins via `version`/`updatedAt`, rejecting stale clients.
- Drizzle schema + forward-only migrations live in `packages/database`.

## Testing

- Vitest on use cases and pure packages with mocked ports; no real
  Postgres/Redis. Integration/E2E scripts are opt-in.
- `*.db.test.ts` (competition, tournament) run the flows against a real Postgres
  and snapshot what they leave behind; CI runs them. They are skipped without
  `TEST_DATABASE_URL`, a migrated database whose name ends in `_test` and is
  **wiped** by the run: `pnpm test:db`. A snapshot diff is a behaviour change:
  update it (`vitest run db.test -u`) only when that change is intended.
- Bancho bridge tests use FakeIRC + mocked osu! fetcher; live IRC smoke is manual.
- `pnpm --filter <pkg> test`; local build must pass before a release
  ([05 — Operations](./05-operations.md#pre-release-verification)).

## Commits

`type(scope): subject` — details and type list in
[commits.md](../development/commits.md). Bodies explain **why**. No
AI/`Co-authored-by` trailers unless requested; never commit secrets.
