# 05 — Operations & delivery

Canonical detail: [docs/operations/](../operations/) and
[docs/architecture/operations-admin.md](../architecture/operations-admin.md).
Referee desktop multi-OS builds, NSIS/DMG packages, signed updater
(`referee-latest/latest.json`), and force-update policy:
[referee-desktop.md](../operations/referee-desktop.md)
(`.github/workflows/referee-desktop-release.yml` + `_referee-package.yml`,
global tags `v*` + `referee-latest`; Win x64 / Linux / macOS only).

## Local development

`pnpm install` → copy `.env.example` to `.env` → `docker compose up -d postgres
redis` → `pnpm db:migrate` → `pnpm dev` (api/ws/worker/bancho) and
`pnpm web:dev` (web :5173). Bun apps load the repo-root `.env`.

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
  tournaments, guilds, donations, members, requests, users, staging-access.
  `/ops/servers` is the same surface as `/ops/guilds`. Gate with
  `@PlatformRoles` / `requirePlatformRole`.
- Discord slash commands: `GET /bot-commands` is the implemented catalog;
  API auto-syncs on boot when the catalog hash changes (`DISCORD_SYNC_COMMANDS_ON_START`);
  `POST /bot-commands/registration` is the manual override. Enforce minRole and
  requiresActiveEdition; lobby import/schedule/staff handlers are real.
- osu! match import uses **client_credentials** (`OSU_CLIENT_ID` / `SECRET`)
  through `createOsuMatchFetcher`; never reuse a user identify token. Without
  credentials the import is link-only.
- Media: host dir `MEDIA_HOST_PATH` → api/worker/cdn nginx service; public base
  `STORAGE_PUBLIC_BASE_URL`. Uploads only through `@osutourney/media` (sharp
  WebP); optional `s3|r2|minio` drivers are not required for single-server.

## Documentation

Ops changes update `docs/operations/` and the matching `docs/ai/` topic in the
same PR. See [AGENTS.md](../../AGENTS.md) for the repository-wide rule.
