# 02 — Development workflow & code style

## Code style

- Simplicity beats premature abstraction. Prefer the **negator and early
  returns**; keep controllers thin; **one use case per file**.
- Depend on **ports** in `domain/` and `application/`; put adapters in
  `infrastructure/`. Nest/Next stay **presentation**. Never leave an empty
  `catch`.
- Mutations write AuditLog and/or emit DomainEvent; side effects (WS, notify,
  jobs) run in observers, not controllers.
- Heavy work belongs in `apps/worker` (BullMQ), with idempotency via Redis locks
  and `processed_events`. Producers enqueue through `packages/queue`.
- Hot reads may use `packages/coalesce` (singleflight); editable records use LWW
  via `version`/`updatedAt` on the row (last-write-wins), rejecting stale clients.
- Drizzle schema and forward-only migrations live in `packages/database`.

## DRY and helpers

- Prefer an **existing** helper in the owning package. Do not add a second
  `sanitize*`, `formatDate` / timezone helper, theme mapper, portal style
  converter, or capabilities checker in `apps/*` or another feature.
- Shared across packages → put it in `contracts`, `domain-kit`, or the **owning
  feature**. UI primitives → `@osutourney/ui` (or a thin web wrapper). Tokens →
  `@osutourney/tokens`.
- Leave a helper **local** when it is used once and encodes no shared policy.
  Extract when a second caller appears or the logic is a named domain rule.
- Derive types with `z.infer` from Zod schemas; do not mirror the same DTO as a
  hand-written interface elsewhere.

## SOLID as practiced here

- **SRP:** one use case / one module responsibility; split when a file mixes
  persistence, policy, and transport mapping.
- **DIP:** application code depends on ports; infrastructure implements them.
- **OCP / ISP:** extend via new use cases or adapters, not by fattening a
  catch-all service; keep port surfaces small.
- Package ownership table: [01 — Architecture](./01-architecture.md).

## Validation

- Shared DTOs are Zod schemas in `packages/contracts`; derive types with
  `z.infer` instead of duplicating interfaces.
- Env is parsed in `config` with `loadEnv` / `loadPublicEnv`.
- Validate at HTTP, WS, job, and form boundaries. Closed enums become `Select`
  controls in the web app, not free-text inputs.

## Testing

- Vitest unit tests of use cases and pure packages; mock ports. No real
  Postgres/Redis in unit tests.
- Fast tests by default; integration/E2E scripts are opt-in. Bancho bridge tests
  use FakeIRC plus a mocked osu! fetcher; live IRC smoke is manual.
- Run `pnpm --filter <pkg> test` and the local build before tagging a release.

## Commits

`type(scope): subject` — imperative, lowercase, no trailing period, ≤72 chars.
Types: `feat`, `fix`, `docs`, `refactor`, `chore`, `test`, `perf`, `ci`, `style`,
`build`. Use a scope when useful (`web`, `api`, `deploy`, `portal`, …). Bodies
explain **why**, not a file list. No AI/`Co-authored-by` trailers unless
explicitly requested. Never commit secrets.

## Docs hygiene

Convention or behavior changes update the relevant `docs/` page and this
`docs/ai/` topic in the same PR. Ops details go in `docs/operations/`, web
details in `docs/web/`. Editor-specific rules stay a single pointer file; do
not duplicate conventions there. See [AGENTS.md](../../AGENTS.md).
