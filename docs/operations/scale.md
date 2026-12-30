# Scale

Replica counts are fixed on purpose in [`docker-stack.yml`](../../docker-stack.yml)
(web/api/worker/bancho-worker: 2, discord/ratings/ws/bancho-gateway/cdn: 1). To change one, edit `deploy.replicas` and push.

Quick temporary change without editing the file (the next deploy resets it):

```bash
docker service scale osutourney_api=3
```

**ws stays at 1.** Clients that cannot use WebSocket fall back to long polling, which needs every request on the same
process, and nothing in front of the service keeps clients sticky. More replicas need sticky sessions first.

## More servers

The database, Blobgate and the volumes live on this server. A second node needs placement constraints for everything
with a volume.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
