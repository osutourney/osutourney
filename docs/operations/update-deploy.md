# Update deploy

1. Bump `version` in each affected app `package.json` and merge to `main` (or run
   the Release workflow with `force_all`).
2. Release **meta** selects bumped apps (`scripts/versioned-apps.sh`); each builds
   via reusable [`_build-image.yml`](../../.github/workflows/_build-image.yml)
   (Buildx + GHA layer cache per app).
3. The deploy job (Environment **`usa`**) copies `deploy/stack.yml`, `deploy/traefik-tls.yml` and
   `scripts/deploy.sh` to the manager and runs `./scripts/deploy.sh api:1.12.1 web:1.12.0 …`.

`scripts/deploy.sh` does four things, in order:

1. **Stack sync** — `docker stack deploy` of `deploy/stack.yml` with `deploy/env/usa.env`. Each app is
   pinned to the tag it is **currently running**, so editing the stack never rolls an app by accident.
   If this release will image-roll services, deploy **does not wait** for config-only restarts
   (env/label changes). The later image update supersedes that roll so the GitHub Action stays fast.
   Stack-only deploys wait (1s poll, up to 90s) until Swarm is idle.
2. **Migrations** — once, when `api`, `worker` or `bancho` are in the release
   (`bun packages/database/src/migrate.ts` from that app’s release image, using `DATABASE_WRITE_URL`).
3. **Parallel roll** — pull each release image once, then `docker service update --detach --image …:<app-version>`
   for **all** listed services at once (`start-first`, `parallelism` = replica count, `monitor` ~15s;
   healthchecks gate readiness), and **one** `wait_idle` until the stack settles. If new tasks never get
   healthy Swarm rolls that service back and the deploy fails, so CI turns red. Brief CPU/RAM spike on
   the single node is expected while old and new tasks overlap.
4. **Prune** — stack sync with `--prune` (volumes are never deleted), with a full idle wait.

Apps that did not change keep running untouched. With no apps listed only steps 1 and 4 run
(for example a `stack.yml` or `usa.env` change).

The migrator splits on `statement-breakpoint` and **skips** already-existing objects (`42710` / `42P07` /
`42701`) so a DB bootstrapped outside drizzle (or a partial prior run) can still record the file and continue.

## Manual

```bash
cd /opt/osutourney-api
./scripts/deploy.sh api:1.12.1 web:1.12.0   # roll api + web to their GHCR tags
./scripts/deploy.sh                        # only sync the stack (stack.yml / usa.env changes)
```

## Apps / images

| App | GHCR | Swarm service | Replicas |
|-----|------|----------------|----------|
| api | `osutourney-api` | `osutourney_api` | 2 |
| ws | `osutourney-ws` | `osutourney_ws` | 2 |
| worker | `osutourney-worker` | `osutourney_worker` | 2 |
| bancho | `osutourney-bancho` | `osutourney_bancho-gateway` (1), `osutourney_bancho-worker` (2) | 1 + 2 |
| web | `osutourney-web` | `osutourney_web` | 2 |

Replica counts are fixed in `deploy/stack.yml` (see [scale](scale.md)).

Web Dockerfile: `apps/web/Dockerfile`. Build-args (repo Variables): `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `NEXT_PUBLIC_APP_URL`.

Release image builds (`_build-image.yml`) use Buildx with GitHub Actions cache
(`scope=osutourney-<app>`), `provenance: false`, and a root `.dockerignore`. App
Dockerfiles install from `package.json` manifests only (source copied in the
build stage) with a BuildKit pnpm store mount.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
