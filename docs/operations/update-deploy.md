# Update deploy

> Describes the previous stack, no longer deployed. Current deploys: [darsena.md](darsena.md).

A push to `main` deploys. [`deploy.yml`](../../.github/workflows/deploy.yml):

1. **ci** — calls [`ci.yml`](../../.github/workflows/ci.yml), the same that checks pull requests. Three jobs in parallel:

   | Job | Builds, lints and tests | Result |
   |---|---|---|
   | `image (server)` | api, ws, worker, bancho and their packages | `osutourney-{api,ws,worker,bancho}:sha-<commit>` |
   | `image (web)` | web and its packages | `osutourney-web:sha-<commit>` |
   | `checks` | everything else (desktop referee…), locales, helpers, audit | — |

   If anything fails, nothing is deployed.
2. **deploy** — joins the tailnet as `tag:ci` and runs [`scripts/deploy.sh`](../../scripts/deploy.sh) on the server over
   SSH, from a temporary folder that is deleted at the end:
   migrations → `docker stack deploy --with-registry-auth -c docker-stack.yml osutourney` → wait until every service is healthy.

What keeps it fast:

- Code is compiled once, in the runner; the images (`deploy/*.Dockerfile`) only copy the result.
- Turborepo keeps the results of earlier runs: packages that did not change are not built or tested again.
- Each server image gets only its app, the packages it uses and their production dependencies (`turbo prune`),
  the last in a layer of their own. While they do not change, that layer is not uploaded or downloaded again.

## Only what changed is restarted

Each image carries the label `com.osutourney.content`: Turborepo's hash of the build (the files of the app and of
the packages it uses, and the versions of their dependencies) plus the Dockerfile and `scripts/build-image.sh`.
`scripts/deploy.sh` compares it with the label of the running service and, when it is the same, leaves the
service on the image it has. The tag of a running service is then the commit where its content last changed.

A change in a package that every app uses, such as `database` or `contracts`, moves them all. A newer build of
the base image (`oven/bun`, `node`) alone moves nothing: it arrives with the next change.

To build an image on your PC, compile first (the Dockerfiles do not) and use the script of the job:

```bash
pnpm exec turbo run build --filter=@osutourney/api...
```

```bash
scripts/build-image.sh api osutourney-api:local
```

Changes only in `docs/`, `*.md` or `apps/referee/` do not deploy. Deploys run one at a time.

If the migrations fail, the apps are not touched. If new containers do not get healthy, Swarm goes back to the previous
ones and the workflow ends in red. Migrations have to work with the previous version of the apps too: both run for a moment.

## bancho has its own pace

bancho runs the live matches, so a push does not restart it, even if its image changed. It moves to the new one only when `version` changes in
`apps/bancho/package.json`, or with **roll_bancho** in a manual run. **When a change affects bancho (also in a shared
package or in the database), bump that version**, and merge it when no matches are being played.

The `version` of the other apps is informative.

## Manual run

Actions → Deploy → Run workflow, on `main`:

| Option | |
|---|---|
| (none) | Builds and deploys the current commit. Use it after changing `PRODUCTION_ENV` |
| `image_tag` | [Rollback](rollback.md) to an image that is already in GHCR |
| `roll_bancho` | Moves bancho too |
| `data_only` | Only PostgreSQL and Redis ([first setup](server-from-scratch.md#4-data-of-a-previous-server-optional)) |

A change of `PRODUCTION_ENV` restarts the services that use the changed value, bancho included.

## Portainer

The stack shows up as created outside of Portainer: use it for logs, restarts and state. Do not edit the stack there,
the next deploy overwrites it.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
