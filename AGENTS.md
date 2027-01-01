# AGENTS.md — OsuTourney

Single entrypoint for **any** AI agent (Claude Code, Cursor, Codex, OpenCode…)
and for human contributors. Reading this file should be enough to know what the
project is, where things live, and which rules are non-negotiable. Open a
`docs/` page **only** when the task needs that detail (see [§6](#6-where-to-read-more)).

## 1. What it is

Tournament platform for [osu!](https://osu.ppy.sh): tournaments → editions →
divisions, registration/screening/assignment, mappools, brackets, lobbies,
match draft, Bancho IRC autoreferee, Discord bot, public branded sites, and a
desktop referee app. Owner: **Lehenna S.A.S. de C.V.** Core hosting is free;
each tournament opens
2 editions a year free; one-time edition credits (via Paddle) add more.

Stack: pnpm 9 + Turborepo monorepo, TypeScript `strict`, Node ≥22 / Bun,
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

## 3. Project tree — where to look / where to change

```
apps/
  api/src/
    main.ts, app.module.ts        Nest bootstrap
    modules/<feature>/            HTTP controllers + Nest wiring (presentation only)
  ws/src/                         Socket.io gateways, realtime.subscriber.ts
  worker/src/                     main.ts, context.ts, consumers/<area>.ts (BullMQ)
  bancho/src/                     autoreferee-host.ts, irc-session-broker.ts
  web/src/
    app/[lng]/                    routes (es|en): dashboard/, ops/, tournaments/,
                                  sheets/, settings/, referee/, legal pages…
    features/<area>/              page-level feature UI (settings, site-pages,
                                  ops, screening, sheets, divisions…)
    components/                   shared web components; shells/ = SiteShell,
                                  DashboardShell, PortalShell, OpsShell…
    lib/                          pure helpers: api.ts, server-api.ts, site-seo.ts,
                                  format-date.ts, edition-surfaces.ts, site-nav.ts…
    hooks/, middleware.ts
  referee/
    src/features/                 home, workspace (MatchWorkspace), irc, local, shell
    src/lib/                      remote-api, irc-bridge, i18n, session-store
    src-tauri/                    Rust shell, updater, installers
packages/
  contracts/        what crosses processes: Zod DTOs, WS payloads, stored shapes and their
                    readers, site-pages schema. Types via z.infer.
  rules/            pure domain logic over those shapes (draft, mod-score, formats, roster
                    rules, referee helpers). No IO; contracts never imports it.
  wiring/           answers each feature port with the features that own the data (server apps only)
  realtime/         publishes to `ot:realtime` and counts read-cache generations (Redis only)
  slots/            mappool slot names, colors and order; used by contracts and ui
  database/         Drizzle schema (src/schema/*.ts) + forward-only migrations (drizzle/)
  features/<name>/  DDD bounded contexts: domain/ application/ infrastructure/
                    (tournament, edition, roster, competition, mappool,
                    identity, billing, bancho-bot, discord-bot, notify, stats,
                    media, operations, product, catalogs, audit, jobs, ladder,
                    contributor, staging-access, community, ratings)
  autoreferee/      internal IRC client + MatchReferee FSM (no Nest/Drizzle/Redis)
  config/           env loading, one loader per process
  domain-kit/       shared domain primitives (AES-GCM crypto, …)
  queue/            BullMQ producers/helpers (no database; idempotency takes a ledger)
  site-templates/   factory bbxlang sheets (.bbx), copied to the `site_templates` table by the API
  coalesce/         singleflight for hot reads
  observability/    logging hooks
  api-client/       HTTP + auth refresh + sockets for web/desktop
  ui/               React kit (Base UI + BEM): components/, kit/, styles/
  tokens/           design tokens CSS (+ JS names), base.css, seasons
  i18n/             locale catalogs (en, es) + helpers
  eslint-config/, typescript-config/
docs/               ai/ (topic rules), architecture/, web/, operations/,
                    development/, legal/
scripts/            deploy.sh (old stack), backup.sh (daily, on the server), codegen/check
                    helpers, i18n checks, grep-no-tailwind, one-off data scripts
deploy/             server/web.Dockerfile, cdn.conf.template, env/production.env.example
docker-stack.yml    production stack (Swarm)
.github/workflows/  ci.yml (checks on pull requests), referee-desktop-release.yml
```

### Typical change → files

| I want to… | Touch |
| --- | --- |
| Add/alter a table | `packages/database/src/schema/<area>.ts` → export it in `src/owners/<module>.ts` → `pnpm db:generate` → migration in `packages/database/drizzle/` |
| Add a DTO / API shape | `packages/contracts/src/*.ts` (Zod), then consumers |
| Add business logic | `packages/features/<name>/src/application/` (one use case per file), ports in `domain/`, adapters in `infrastructure/` |
| Expose an endpoint | `apps/api/src/modules/<name>/` (thin controller → use case) |
| Background / slow work | enqueue via `packages/queue`, consume in `apps/worker` |
| Realtime event | emit DomainEvent → observer → `apps/ws`; client `useRealtimeRoom` / `useEditionRealtime` |
| New page / route | `apps/web/src/app/[lng]/…` (RSC `page.tsx`) + island `*-client.tsx` in `features/` |
| UI primitive | `packages/ui` (BEM) + tokens in `packages/tokens` |
| Public site view (edition page) | live: `/ops/site-templates` (table `site_templates`); shipped default: `.bbx` in `packages/site-templates/src/`; data in the `/bbx` context (`contracts/bbx-context.ts` + `api/modules/edition/build-bbx-context.ts`) |
| Text in the UI | `packages/i18n/src/locales/{es,en}/<namespace>.json` — both locales |
| Bancho / referee behavior | engine `packages/autoreferee`, host `apps/bancho`, orchestration `packages/features/bancho-bot`, desktop `apps/referee` |
| Version / release | [docs/operations/release.md](docs/operations/release.md) |
| Deploy / CI | `docker-compose.yml`, `Dockerfile`, `.github/workflows/ci.yml` |

Full feature checklist: [docs/development/add-feature.md](docs/development/add-feature.md).
What is implemented per area: [docs/architecture/inventory.md](docs/architecture/inventory.md).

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
- **Docs:** when behavior or a convention changes, update the matching `docs/`
  page (and `docs/ai/` topic) in the same change. When docs and code disagree,
  fix both.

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

This file is the only instruction file. Do **not** create `.cursorrules`,
`.cursor/rules/*.mdc`, `CLAUDE.md` copies or similar with duplicated rules;
tools that need their own file should contain a one-line pointer here.
