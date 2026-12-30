# 01 — Architecture & boundaries

Processes, stack and the project tree are in [AGENTS.md](../../AGENTS.md).
Canonical detail: [docs/architecture/overview.md](../architecture/overview.md).

## Package ownership

| Package | Owns | Must not contain |
| --- | --- | --- |
| `contracts` | Zod DTOs / WS payloads / stored shapes and their readers | React, Nest, `rules` |
| `rules` | pure domain logic over contract shapes (draft, mod score, formats, roster rules, referee helpers) | IO, React, Nest |
| `config` | one env loader per process (`loadApiEnv`, `loadWsEnv`, `loadWorkerEnv`, `loadBanchoEnv`) and `loadPublicEnv`; each validates only what its process reads | UI |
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
must not import Nest/Drizzle/Redis. Side effects do not belong in controllers. Slow or external ones go through the outbox: the
app records an event (`recordOutboxEvent`, schema in `contracts/src/outbox.ts`) and the
worker relays it to the `outbox.effects` queue (`consumers/outbox.ts`). The Discord roles
of rosters and the invitation DMs go this way. An upload's re-encoding is asked of the worker while the
request waits (`media.optimize`); without an answer the file is stored as it came.

In a feature, rules go in `domain/` (no IO) and `application/` (use cases); what it needs from its own
tables is stated in `src/stores.ts` (and from other modules in `src/sources.ts`), and `infrastructure/`
answers it and exports a `create<Name>Store(db)` factory that the apps call. The ports stay at the root
because they name row types of `database`, which `domain/` and `application/` may not import. Change the
port and its adapter together, and record behaviour against Postgres (`*-flows.db.test.ts`) before moving
a query.

## Enforced boundaries

`pnpm boundaries:check` (CI) fails when coupling grows:

- `domain/` and `application/` import no Drizzle, database, Nest, Redis or BullMQ,
  and nothing from `infrastructure/`.
- Each table has one writing module: the file of
  [`packages/database/src/owners/`](../../packages/database/src/owners) that exports
  it. A new table must be given an owner; everyone else calls a use case or helper of
  that module. Tables are imported from their owner
  (`@osutourney/database/<owner>`), so an import says whose data it touches; the
  package root has only the client and helpers.
- Features read no `process.env`; apps never import each other; files stay under
  700 lines.
- Apps import no table or query operator: they call a read or use case of the
  owning feature (`*-reads.ts`).
- A module reads only its own tables. `catalogs`, `stats`, `ratings` and `operations`
  (the admin panel, which writes only its own tables) are the declared reporting
  modules and may read any.
- A feature depends on no other feature (`audit` aside).
- `Database` handles, Drizzle and raw SQL stay in `infrastructure/`.
- A feature package's `index.ts` only re-exports, so no logic escapes the layer rule.
- Web features do not import each other in a circle: what both need goes to `lib/` or
  `components/`.
- Apps build no repository, read no `process.env` and inject no database into controllers.
- Web `components/`, `lib/` and `hooks/` import no feature, except the platform ones
  (`i18n`, `auth`, `realtime`). `components/shells/` composes the app and may import any.

A module that needs another one's data declares a port (`CompetitionSources`) and
`@osutourney/wiring` answers it with the owners' reads; apps pass it in and
features never import it.

A use case receives its port, not a `Database`: competition rules take a
`CompetitionStore` (`createCompetitionStore(db)` in apps) and the public
directory a `TournamentDirectoryReader`. SQL lives only in the Drizzle adapter.

Existing debt is listed in `scripts/boundaries-baseline.json` and may only
shrink: after removing some, run `pnpm boundaries:update`. Never add entries by
hand to get a change through.

## Contracts between processes

- **Responses:** shapes clients depend on live in `contracts`
  (`competition-views.ts`, `entity-views.ts`). The `view-conformance.ts` files
  in the features (and in `apps/referee/src/lib`) stop compiling if a column, a
  joined list field or a client type drifts from them.
  Clients type their reads with those views (`features/*/api.ts` in web,
  `lib/remote-api.ts` in the referee app) and keep the type to the point of
  use: casting a response to `Record<string, unknown>` hides a field the server
  never sends. Declare the view in `contracts` (`entity-views.ts`, `competition-views.ts`,
  `read-views.ts`), register the endpoint in `published-contracts.ts` and use the
  type in `apiGet<View>`. Only free-form JSON settings stay as records. The views
  in `read-views.ts`, and the edition and pool ones, have no compile-time proof:
  check them against a live response when the endpoint changes.
- **Settings JSON:** read `editions.settings`, `tournaments.settings` and
  `lobbies.settings` with `readEditionSettings`, `readTournamentSettings` and
  `readLobbySettings` (`contracts`), and add a new key to that schema. A wrong-shaped
  value is ignored on read, so write over the stored object
  (`patchedEditionSettings`), never over the parsed one.
- **Requests:** every body is parsed with a `contracts` schema
  (`api-inputs.ts` for the small ones). The generator reads each controller to
  publish that body, so parse `@Body()` with a schema exported by `contracts`
  (`schema.parse(body)` or `parseBody(schema, body)`, in the handler or a private
  method of it) and write route paths as plain strings, or the check fails.
  Clients send ids as JSON numbers (`toEntityId`), as the OpenAPI says; that
  `idSchema` also accepts text is tolerance, not part of the contract.
- **Write responses:** the OpenAPI takes each one from the handler's TypeScript
  type, so a change in what the code returns shows up as a diff of the file.
  Where the type is lost behind a port, declare the view in
  `writeResponseViews` (or `undescribedWrites`, with the reason); the check fails
  on a route with neither.
- **Ids computed in SQL** (`sql<number>`) arrive as text for `bigint` columns:
  add `.mapWith(Number)`.
- **Auth settings:** features never read the environment; `api` and `ws` pass
  them to `configureAuth` at boot.
- **Outside TypeScript:** `packages/contracts/schema/` publishes those views as
  OpenAPI and the messages below as JSON Schema
  (`pnpm contracts:generate`; see the package README).
- **Messages:** jobs, commands and realtime envelopes carry `v` (absent = 1,
  `contracts/messaging.ts`). An incompatible change takes the next number.
- **Realtime:** each writing process calls `configureRealtime(redisUrl)` at boot.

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
