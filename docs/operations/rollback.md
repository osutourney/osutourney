# Rollback

Swarm keeps the previous spec of every service, so rollback is one command per app (run as `deploy` on the manager):

```bash
docker service rollback osutourney_api          # back to the previous version of that service
docker service rollback osutourney_bancho-gateway osutourney_bancho-worker
```

To a specific per-app image tag (the `:<version>` tags stay in GHCR):

```bash
cd /opt/osutourney-api
./scripts/deploy.sh api:1.12.0 web:1.12.0
```

A failed rollout already rolls back by itself (`failure_action: rollback` in `deploy/stack.yml`), and the
deploy job fails.

Migrations are forward-only: a rollback does not undo schema changes. Write migrations so the previous
version of the app still works with the new schema.

`deploy/releases/current` / `prev` record the last per-app versions applied by `scripts/deploy.sh`
(multi-line `api=…` / `web=…`; informational — the running image tags are the source of truth:
`docker service ls`).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
