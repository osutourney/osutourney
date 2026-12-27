# 01 — Architecture & boundaries

Processes, stack and the project tree are in [AGENTS.md](../../AGENTS.md).
Canonical detail: [docs/architecture/overview.md](../architecture/overview.md).

## Package ownership

| Package | Owns | Must not contain |
| --- | --- | --- |
| `contracts` | Zod DTOs / WS payloads / pure helpers | React, Nest |
| `config` | env loaders (`loadEnv` / `loadPublicEnv`) | UI |
| `database` | Drizzle schema + migrations | Next routes, domain logic |
| `features/*` | domain + use cases + adapters | Next routes, Nest controllers |
| `domain-kit` | shared domain primitives | feature-specific rules |
| `tokens` | CSS variables and JS names | React, routes |
| `ui` | DOM + BEM primitives (web/Tauri) | API, Next routes, React Native |
| `portal` | typed blocks and style→CSS | CRUD, TipTap/HTML |
| `api-client` | HTTP, auth refresh, sockets | UI, CSS |
| `i18n` | locales + helpers | UI chrome |
| `apps/*` | Nest/Bun processes, Next app | cross-cutting CSS in APIs |

A future React Native client reuses `api-client`, `tokens` JS and `i18n` via a
separate `ui-native` package: keep app routes out of shared packages and web CSS
out of RN-ready packages.

## DDD placement

```
domain/          entities, value objects, domain events, ports
application/     use cases (one per file), event observers
infrastructure/  Drizzle/Redis/HTTP adapters
presentation/    controllers (apps only)
```

Lives in `packages/features/<name>` or `apps/*/src/modules/<name>`. Domain code
must not import Nest/Drizzle/Redis; side effects belong in observers.

## Resource REST vs view REST

- Resource endpoints for CRUD/detail; mutations always resource REST + Zod.
- Add a **view composite** (`site-bundle`, `brackets-bundle`, `stats-bundle`,
  `tournament-cards`) when a page would otherwise fire many GETs; aggregate in
  the API, not in the client.
- No GraphQL for the first-party Next client.
- One route per operation, no alias prefixes or legacy twins. `/dashboard/*` =
  staff/captain actions on a resource id; `/user/*` = the authenticated user
  acting on themself (the user id comes from the JWT, never from the body or
  query). Controllers throw HTTP exceptions (`BadRequest`/`NotFound`), never a
  bare `Error` (that is a 500). A fixed route must be registered before a
  `:param` one that would swallow it, across modules too
  (`route-order.test.ts` checks it).

## Naming and identity

- PK/FK are **bigint identity**; URLs and APIs use the same numeric `id`
  (no UUID, no parallel `sid`). Exception: desktop **local mode** data, which
  never reaches the API.
- Domain/API fields `camelCase`; relation/FK keys `snake_case` (`user_id`).
- Files kebab-case; Nest classes PascalCase; web uses App Router + BEM.
- `captain_id` on API routes is a **user** id, not a `captainPlayerId`.
- Entity-id routes need `edition_id` for the staff guard.

Generated code rule: see [07 — Bancho](./07-bancho-autoreferee.md#scores-and-generated-helpers).
