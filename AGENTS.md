# AGENTS.md — OsuTourney

Single entrypoint for **any** AI agent (Claude Code, Cursor, Codex, OpenCode…)
and for human contributors. This file, [docs/map.md](docs/map.md) (where things are)
and [docs/standards.md](docs/standards.md) (shared base, including how Claude's agents
work) should be enough to start. This file wins over the shared base. Open another
`docs/` page **only** when the task needs that detail (see [§6](#6-where-to-read-more)).

## 1. What it is

Tournament platform for [osu!](https://osu.ppy.sh): tournaments → editions →
divisions, registration/screening/assignment, mappools, brackets, lobbies,
match draft, Bancho IRC autoreferee, Discord bot, public branded sites, and a
desktop referee app. Owner: **Lehenna S.A.S. de C.V.** Core hosting is free;
each tournament opens
2 editions a year free; one-time edition credits (via Paddle) add more.

Stack: pnpm 12 + Turborepo monorepo, TypeScript `strict`, Node 26 / Bun 1.5,
NestJS (api/ws), BullMQ + Redis, Postgres + Drizzle, Next.js App Router
(React 19), Tauri v2 (desktop), Zod everywhere at the edges, Vitest.

## 2. Processes (never merge them)

| App | Runtime / port (dev) | Role |
| --- | --- | --- |
| `apps/api` | Nest on Bun · :3000 | REST only. Enqueues jobs; **no Socket.io, no heavy work** |
| `apps/ws` | Nest + Socket.io · :3001 | Realtime (Redis adapter, `ot:realtime` channel) |
| `apps/worker` | Bun · BullMQ · `WORKER_ROLE=jobs\|discord\|ratings\|all` | Consumers; idempotent jobs (`JobRun`, `processed_events`). Prod runs one service per role (`worker`, `discord`, `ratings`) |
| `apps/bancho` | Bun · `BANCHO_ROLE=gateway\|worker\|all` | Bancho IRC host; runs the autoreferee FSM |
| `apps/web` | Next.js · :5173 | Public site, tournament portals, dashboard, `/ops` |
| `apps/referee` | Tauri v2 + Vite · :1420 | Desktop referee: local IRC + remote API/WS |

Postgres = write primary (`dbWrite` commands / `dbRead` queries). Redis = BullMQ,
Socket.io adapter, leases/locks. Prod = one Docker Swarm stack `osutourney`
(`docker-stack.yml`); local = `docker-compose.yml` (Postgres + Redis only).

## 3. Project map

The tree and the "I want to… → touch" table are in [docs/map.md](docs/map.md).
A change that adds, moves or removes a folder, entry point or generated file updates it.

## 4. Non-negotiables

- **Processes stay separate** (§2). Heavy work → worker; never consume queues in api/ws.
- **V1 domain:** Tournament → Edition → per-Edition Divisions. Edition is the only
  periodicity concept (`draft → registration → screening → assignment → active → completed`).
  Registration is divisionless; **assignment state is the source of truth** for
  participation. No Season, Phase, tryouts, promotion/relegation, ladder movement.
- **Layers:** domain code never imports Nest/Drizzle/Redis; depend on ports.
  DTOs in `contracts`, env in `config`, schema in `database`. Zod at every edge
  (HTTP, WS, jobs, forms); types via `z.infer`, never hand-mirrored interfaces.
- **One writer per table**, and no new coupling: `pnpm boundaries:check`
  ([enforced boundaries](docs/ai/01-architecture.md#enforced-boundaries)).
- **Mutations** write AuditLog and/or emit DomainEvent; side effects (WS,
  notifications, jobs) do not belong in controllers: slow or external ones go
  through the [outbox](docs/ai/01-architecture.md) to the worker.
- **IDs:** bigint identity PK/FK, same numeric `id` in URLs/APIs (no UUID, no `sid`).
  API/domain fields `camelCase`; FK fields `snake_case` (`edition_id`). Files kebab-case.
- **Web UI:** **no Tailwind**; BEM + `@osutourney/tokens` + `@osutourney/ui`. No
  native `<select>`, `confirm()`, `prompt()` or date inputs — use the kit.
- **i18n:** `es` (default) and `en` always complete in the same change.
- **Style:** early returns, thin controllers, reuse the owning package's helper
  before writing a new one (DRY), never an empty `catch`.
- **Tests:** Vitest with mocked ports; no real Postgres/Redis in unit tests.
- **Generated file:** `packages/contracts/schema/*.json` — run
  `pnpm contracts:generate`; never hand-edit (CI checks drift).
- **Generated file:** `packages/autoreferee/src/score/from-contracts.ts` — run
  `pnpm autoreferee:codegen-helpers`; never hand-edit (CI checks drift).
- **Commits:** `type(scope): subject` (imperative, lowercase, ≤72 chars). No
  AI / `Co-authored-by` trailers unless asked. Never commit secrets.
- **Releases:** tag and GitHub release are `vX.Y.Z`, the repository version; never
  `deploy-n` or any other name. Bump and publish as in
  [docs/operations/release.md](docs/operations/release.md).
- **License:** `LicenseRef-Osutourney-Community-1.0` in every `package.json`;
  not MIT. Never edit LICENSE/NOTICE to "simplify".
- **Interface:** dark is the default theme; `es` is the default language; no Tailwind;
  the themed `title` tooltip is allowed (`enableFeedback()` styles it). Detail:
  [04 — Web, UI & i18n](docs/ai/04-web-ui-i18n.md).
- **Docs:** when behavior or a convention changes, update the matching `docs/`
  page (and `docs/ai/` topic) in the same change. When docs and code disagree,
  fix both.

## Theme

- **Concept:** tournament night: preparation and play, with fun.
- **Motif:** the lines of the bracket.
- **Palette:** light blue leads and light purple is the second accent, dark by default
  (`packages/tokens/src/tokens.css`). Tournaments and editions bring their own brand colour.
- **Shapes and motion:** pill controls, round cards, short calm motion; detail in
  [04 — Web, UI & i18n](docs/ai/04-web-ui-i18n.md#visual-style).
- A theme never changes the wording of errors, confirmations or security messages.

## 5. Commands

```bash
pnpm install && cp .env.example .env
docker compose up -d postgres redis
pnpm db:migrate
pnpm dev            # api + ws + worker + bancho
pnpm web:dev        # Next.js :5173
pnpm --filter @osutourney/<pkg> test|lint|build
pnpm --filter @osutourney/referee tauri:dev
```

Checks before release (local build must exit 0):
`node scripts/check-standards.mjs`,
`pnpm autoreferee:check-helpers`, `pnpm contracts:check`, `pnpm boundaries:check`, `pnpm i18n:check`,
`pnpm grep:no-tailwind`,
`pnpm exec turbo run build lint test typecheck`. Full list:
[docs/ai/05-operations.md](docs/ai/05-operations.md#pre-release-verification).

## 6. Where to read more

Open **one** topic that matches the task; follow its links only if needed.

| Task touches… | Read |
| --- | --- |
| Package boundaries, DDD, REST vs view endpoints | [01 — Architecture](docs/ai/01-architecture.md) |
| Code style, DRY, validation, tests | [02 — Development](docs/ai/02-development.md) |
| Editions, divisions, assignment, automation rules | [03 — Domain](docs/ai/03-domain.md) |
| Web UI, forms, lists, SSR/SEO, portal, i18n | [04 — Web, UI & i18n](docs/ai/04-web-ui-i18n.md) |
| Local dev, CI/CD, deploy, ops admin, Discord, media | [05 — Operations](docs/ai/05-operations.md) |
| Licenses, edition credits | [06 — Billing](docs/ai/06-billing.md) |
| Bancho, autoreferee, referee sheet & desktop app | [07 — Bancho & referee](docs/ai/07-bancho-autoreferee.md) |
| Auth, CORS, secrets, audit, concurrency | [08 — Security](docs/ai/08-security-audit.md) |
| License, attribution, CLA | [09 — Legal](docs/ai/09-legal.md) |

Human-oriented index: [docs/README.md](docs/README.md). Each app/package has its
own `README.md` with how to run it alone.

## 7. Agent adapters

Do **not** create `.cursorrules`, `.cursor/rules/*.mdc` or similar with duplicated
rules; tools that need their own file only point here. `CLAUDE.md` only imports this
file, the shared base and the map; `.claude/agents/` defines `Explore` (reads) and
`implementer` (writes code).
