# Scale

Replica counts are fixed on purpose in [`deploy/stack.yml`](../../deploy/stack.yml)
(web/api/ws/worker: 2, bancho-worker: 2, bancho-gateway: 1). To change one:

1. Edit `deploy.replicas` in `deploy/stack.yml`.
2. Ship it: tag a release, or on the manager run `./scripts/deploy.sh <current version>` (stack sync only).

Quick temporary change without editing the file (it is reset by the next stack sync):

```bash
docker service scale osutourney_api=3
```

## More capacity

Add a node ([add-server](add-server.md)) so Swarm can schedule extra tasks.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
