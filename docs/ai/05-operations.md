# 05 — Operations & delivery

Canonical detail: [docs/operations/](../operations/) and
[docs/architecture/operations-admin.md](../architecture/operations-admin.md).
Referee desktop multi-OS builds, NSIS/DMG packages, signed updater
(`referee-latest/latest.json`), and force-update policy:
[referee-desktop.md](../operations/referee-desktop.md)
(`.github/workflows/referee-desktop-release.yml` + `_referee-package.yml`,
global tags `v*` + `referee-latest`; Win x64 / Linux / macOS only).

## Local development

Commands are in [AGENTS.md](../../AGENTS.md#5-commands); full setup (ports,
`.env.local`, Discord callback) in
[getting-started.md](../development/getting-started.md).

## CI/CD

- `ci.yml` (PRs, and called by `deploy.yml`): each package is built, linted and tested once, in the job that needs
  it: `image (server)`, `image (web)` or `checks` (the rest + helper drift, locales, Tailwind, audit; `pnpm knip`
  is advisory). Shared steps: `.github/actions/setup`. A new server app goes in the `apps` and `filter` of `image (server)`,
  in the exclusions of `checks`, in `scripts/build-image.sh`, `scripts/deploy.sh` and `docker-stack.yml`.
- One image per process, built by `scripts/build-image.sh <app> <image:tag>` (the same locally): it only packs
  what was already compiled (`deploy/{server,web}.Dockerfile`). A server image holds its app, the packages it
  uses (`turbo prune`) and their production dependencies: what a package imports at runtime goes in its own
  `dependencies`, never in `devDependencies` and never borrowed from another package.
- Push to `main` → `deploy.yml`: `ci.yml` + five GHCR images (`osutourney-{api,ws,worker,bancho,web}`;
  tag `sha-<commit>`) → SSH over Tailscale → `scripts/deploy.sh` on the server: migrations,
  `docker stack deploy`, wait, fail if Swarm rolled back ([update-deploy](../operations/update-deploy.md)).
- **A service only restarts when its image changed**: the label `com.osutourney.content` (Turborepo's build
  hash plus the image recipe) is compared with the one of the running service.
- **bancho moves only when `apps/bancho/package.json` changes version**, so a push never
  interrupts a match. Bump it when a change affects bancho, shared packages included.
- Stack: `docker-stack.yml`. No published ports: Nginx Proxy Manager reaches web/api/ws/cdn through `proxy_net`;
  the rest is only in `osutourney_internal`. Inside the stack use full service names (`osutourney_api`), because
  `proxy_net` is shared with other stacks.
- Settings: one secret, `PRODUCTION_ENV` (template `deploy/env/production.env.example`), in the GitHub environment
  `production`. A new variable goes in the template **and** in `docker-stack.yml`.
- Replicas are fixed in `docker-stack.yml`; `ws` stays at 1 ([scale](../operations/scale.md)).
- Rollback: Deploy workflow with `image_tag` ([rollback](../operations/rollback.md)). New host:
  [server-from-scratch](../operations/server-from-scratch.md). Local Compose is for dev only.

## Pre-release verification

Before merging to `main` (it deploys), the **local build must exit 0**
(not just an IDE typecheck):

```bash
pnpm install --frozen-lockfile
pnpm autoreferee:check-helpers
pnpm contracts:check
pnpm audit --prod --audit-level=high
pnpm i18n:check
pnpm exec turbo run build lint test typecheck
pnpm --filter @osutourney/web... build
pnpm --filter @osutourney/api... build   # when api/database/features/contracts change
pnpm --filter @osutourney/autoreferee test
pnpm --filter @osutourney/referee build  # Vite only; Tauri is the manual workflow
```

## Platform operations

- Roles: owner · operations · reviewer · technician · billing (donation records) ·
  support — distinct from edition staff. Surfaces: overview, directory,
  tournaments, guilds, donations, members, requests, users, staging-access,
  client-tokens (`otc_` read tokens for partner editors; owner/operations).
  `/ops/servers` is the same surface as `/ops/guilds`. Gate with
  `@PlatformRoles` / `requirePlatformRole`.
- Discord notices (`packages/features/notify/src/domain/templates.ts`, screening announcement, invite
  links) go out in the language of the tournament of the edition (`noticeLanguage`), `es` when it
  has none. Every template needs both languages; dates are Discord timestamps.
- Slash command answers (`packages/features/discord-bot/src/domain/replies.ts`, both languages) use the language
  of the tournament too; without one, the Discord language of who asks. A command returns a `Reply`
  (`say((t) => …)`), never a finished text. The rules of other packages speak English: add the Spanish of a
  new one that a command can hit to `domain-errors.ts`. Command names and descriptions stay in English.
- Discord slash commands: `GET /bot-commands` is the implemented catalog;
  API auto-syncs on boot when the catalog hash changes (`DISCORD_SYNC_COMMANDS_ON_START`);
  `POST /bot-commands/registration` is the manual override (platform owner/operations only). Commands act only on
  the current edition of the server and ask for the same staff capability as the dashboard. They go
  through the web use cases (`DiscordBotActions`, wired in `apps/api/src/modules/discord-bot`).
- osu! match import uses **client_credentials** (`OSU_CLIENT_ID` / `SECRET`)
  through `createOsuMatchFetcher`; never reuse a user identify token. Without
  credentials the import is link-only.
- Media: only through `@osutourney/media` (sharp → WebP) to Blobgate (S3); the `cdn` service serves the public
  reads at `STORAGE_PUBLIC_BASE_URL` ([media-storage](../operations/media-storage.md)). `STORAGE_DRIVER=local` is for development.
