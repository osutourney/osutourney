# 01 — Architecture & boundaries

Canonical detail: [docs/architecture/overview.md](../architecture/overview.md).

## Stack and processes

- pnpm + Turborepo; TypeScript `strict`; Bun for API/CI; Nest is a Node adapter;
  Next.js runs on Node.
- **Never merge processes:** `apps/api` (REST), `apps/ws` (Socket.io),
  `apps/worker` (BullMQ), `apps/bancho` (`BANCHO_ROLE` gateway/worker/all),
  `apps/web` (Next App Router on :5173 in dev), and `apps/referee` (Tauri v2
  desktop app on :1420 in dev with local Bancho IRC + remote API/WS).
- **Resource REST vs view REST:** keep CRUD/detail as resource endpoints; add
  view composites (`portal-bundle`, `brackets-bundle`, `stats-bundle`,
  `tournament-cards`) when a page would otherwise fire many parallel/serial
  GETs. Mutations stay REST+Zod. Do not adopt GraphQL for the first-party
  Next client. Detail: [docs/architecture/overview.md](../architecture/overview.md).
- Redis backs BullMQ, the Socket.io adapter, leases/locks, and `ot:realtime`.
  Postgres is the write primary; `dbWrite` for commands, `dbRead` for queries.
  Docker Compose locally; a single Docker Swarm stack (`osutourney`) in prod,
  including web.
- Shared packages: `contracts` (Zod DTOs/WS payloads), `config` (`loadEnv` /
  `loadPublicEnv`), `database`, `domain-kit`, `queue`, `coalesce`,
  `observability`, `tokens`, `ui`, `api-client`, `i18n`, `portal`,
  `features/*`, and the internal `autoreferee` package.

## Package ownership

| Package | Owns | Must not contain |
| --- | --- | --- |
| `contracts` | Zod DTOs / WS payloads | React, Nest |
| `config` | env loaders | UI |
| `database`, `features/*` | Drizzle schema + domain | Next routes |
| `tokens` | CSS variables and JS names | React, routes |
| `ui` | DOM + BEM primitives (web/Tauri) | API, Next routes, React Native |
| `portal` | typed blocks and style→CSS | CRUD, TipTap/HTML |
| `api-client` | HTTP, auth refresh, sockets | UI, CSS |
| `i18n` | locales + helpers | UI chrome |
| `apps/*` | Nest/Bun processes, Next app | cross-cutting CSS in APIs |

A future React Native client should reuse `api-client`, `tokens` JS, and
`i18n` via a separate `ui-native` package. Keep app routes out of shared
packages and web CSS out of RN-ready packages.

## DDD placement

```
domain/          entities, value objects, domain events, ports
application/     use cases, event observers
infrastructure/  Drizzle/Redis/HTTP adapters
presentation/    controllers (apps only)
```

Live in `packages/features/<name>` or `apps/*/src/modules/<name>`. Domain code
must not import Nest/Drizzle/Redis; side effects belong in observers.
Shared primitives go in `packages/domain-kit`.

## Naming and identity

- Domain/API fields: `camelCase`. Relation/FK keys: **snake_case** (`user_id`).
- Files: kebab-case. Nest classes: PascalCase. Web: App Router + BEM.
- Primary keys and foreign keys are **bigint identity**; URLs and APIs use the
  same numeric `id`. No UUIDs and no parallel `sid`.
- `captain_id` on API routes means a **user** id, not a Nest `captainPlayerId`.

## Generated code

`packages/autoreferee/src/score/from-contracts.ts` is an internal generated copy
of `packages/contracts/src/mod-score.ts`. Regenerate with
`pnpm autoreferee:codegen-helpers`, verify with
`pnpm autoreferee:check-helpers`, and never edit the output by hand. The copy is
internal to the monorepo; no external repository sync is involved.
