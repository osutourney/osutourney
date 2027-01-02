# Map

Where things are. Rules: [AGENTS.md](../AGENTS.md) and [standards.md](standards.md). Processes: [AGENTS.md §2](../AGENTS.md#2-processes-never-merge-them).

## Tree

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

## Typical change → files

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
| Sheet editor and its preview | `apps/web/src/features/site-pages/sheet-*.tsx`; preview frame route `app/[lng]/sheet-preview` |
| Text in the UI | `packages/i18n/src/locales/{es,en}/<namespace>.json` — both locales |
| Bancho / referee behavior | engine `packages/autoreferee`, host `apps/bancho`, orchestration `packages/features/bancho-bot`, desktop `apps/referee` |
| Version / release | [docs/operations/release.md](operations/release.md) |
| Deploy / CI | `docker-compose.yml`, `Dockerfile`, `.github/workflows/ci.yml` |

Full feature checklist: [docs/development/add-feature.md](development/add-feature.md).
What is implemented per area: [docs/architecture/inventory.md](architecture/inventory.md).

## Standards and releases

`scripts/check-standards.mjs` (configured in `scripts/standards.json`) enforces [standards.md](standards.md): run by
`.github/workflows/standards.yml` and the `.githooks/commit-msg` hook. Publishing: [releasing.md](releasing.md).
