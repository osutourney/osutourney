# Update deploy

A push to `main` deploys. [`deploy.yml`](../../.github/workflows/deploy.yml):

1. **ci** — calls [`ci.yml`](../../.github/workflows/ci.yml), the same that checks pull requests. Three jobs in parallel:

   | Job | Builds, lints and tests | Result |
   |---|---|---|
   | `image (server)` | api, ws, worker, bancho and their packages | `osutourney-server:sha-<commit>` |
   | `image (web)` | web and its packages | `osutourney-web:sha-<commit>` |
   | `checks` | everything else (desktop referee…), locales, helpers, audit | — |

   If anything fails, nothing is deployed.
2. **deploy** — joins the tailnet as `tag:ci` and runs [`scripts/deploy.sh`](../../scripts/deploy.sh) on the server over
   SSH, from a temporary folder that is deleted at the end:
   migrations → `docker stack deploy --with-registry-auth -c docker-stack.yml osutourney` → wait until every service is healthy.

What keeps it fast:

- Code is compiled once, in the runner; the images (`deploy/*.Dockerfile`) only copy the result.
- Turborepo keeps the results of earlier runs: packages that did not change are not built or tested again.
- The server image gets only the production dependencies of its four apps (`turbo prune`), in a layer of their own. With the same lockfile it is not uploaded, and the server does not
  download it again.

To build an image on your PC, run the commands of the job first: the Dockerfiles do not compile.

Changes only in `docs/`, `*.md` or `apps/referee/` do not deploy. Deploys run one at a time.

If the migrations fail, the apps are not touched. If new containers do not get healthy, Swarm goes back to the previous
ones and the workflow ends in red. Migrations have to work with the previous version of the apps too: both run for a moment.

## bancho has its own pace

bancho runs the live matches, so a push does not restart it. It moves to the new image only when `version` changes in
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
