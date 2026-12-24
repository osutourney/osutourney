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

- CI runs on PRs: helper drift check, production dependency audit
  (`pnpm audit --prod --audit-level=high`), advisory `pnpm knip`, locale keys,
  then `turbo run build lint test typecheck`. `typecheck` waits on the same
  package's `build` so Next.js `.next/types` is complete before `tsc`.
- Push to `main` → rebuild only apps whose `package.json` version bumped
  (`scripts/versioned-apps.sh`) → each bumped app via reusable
  `_build-image.yml` → GHCR (Buildx + GHA layer cache per app,
  `provenance: false`) → one SSH step runs
  `./scripts/deploy.sh api:1.12.1 web:1.12.0 …`: stack sync without waiting when
  images will roll next (apps stay on their running tag until the image update),
  migrations once, then **parallel** `docker service update
  --detach` for all changed services + **one** `wait_idle` (`start-first`,
  parallelism = replicas, monitor ~15s; healthcheck + Swarm rollback on failure),
  then prune. A failed build skips the
  deploy; an empty change set still syncs the stack. Global tags `v*` do **not**
  deploy servers (changelog / referee only).
- Bootstrap (orphan first commit on a clean repo): `versioned-apps.sh` forces all
  five server apps once — configure Environment `usa` + Variables before that push,
  or use `skip_deploy` / disable Actions until ready ([release.md](../operations/release.md)).
- Region `usa`: `HOST` + `SSH_PRIVATE_KEY` (user `deploy`); path
  `/opt/osutourney-api`; stack `osutourney`. Build args are
  `NEXT_PUBLIC_API_URL` / `_WS_URL` / `_APP_URL`; `force_all` rebuilds everything.
- Replicas are fixed in `deploy/stack.yml`. No Prometheus/Grafana, no read replica.
  `lehenna_cdn` (cdn.lehenna.com) is a standalone service outside the stack: never touch it.
- Rollback: `docker service rollback osutourney_<app>` or
  `./scripts/deploy.sh api:1.12.0 web:1.12.0`. New host: `scripts/bootstrap.sh`.
  Local Compose is for dev only; prod is `deploy/stack.yml` with `deploy/env/usa.env`.

## Pre-release verification

Before bumping app versions / merging to `main` (or `force_all`), the **local build must exit 0**
(not just an IDE typecheck):

```bash
pnpm install --frozen-lockfile
pnpm autoreferee:check-helpers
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
- Discord notices (`packages/features/notify/src/templates.ts`, screening announcement, invite
  links) go out in the language of the tournament of the edition (`noticeLanguage`), `es` when it
  has none. Every template needs both languages; dates are Discord timestamps.
- Slash command answers (`packages/features/discord-bot/src/replies.ts`, both languages) use the language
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
- Media: host dir `MEDIA_HOST_PATH` → api/worker/cdn nginx service; public base
  `STORAGE_PUBLIC_BASE_URL`. Uploads only through `@osutourney/media` (sharp
  WebP); optional `s3|r2|minio` drivers are not required for single-server.
