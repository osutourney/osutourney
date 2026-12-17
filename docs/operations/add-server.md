# Add server (same region)

1. Install Docker on the host (see [server-from-scratch](server-from-scratch.md); `scripts/bootstrap.sh` runs `swarm init`, so for a worker node only install Docker and **do not** `swarm init`).
2. On the **manager**, get a join token:

```bash
docker swarm join-token worker
```

3. On the new node, run the printed `docker swarm join ...` command.
4. Optionally pin services with placement constraints; otherwise Swarm schedules freely.
5. Scale up replicas if desired ([scale](scale.md)).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
