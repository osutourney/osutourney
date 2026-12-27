# Troubleshooting

| Symptom | Check |
|---------|--------|
| API down | `docker service ls`, `docker service logs osutourney_api` |
| WS not multi-instance | Redis URL, `@socket.io/redis-adapter`; `ws` runs one replica |
| Duplicate job runs | Redis lock + `processed_events`; unique `event_id` |
| Stale reads after write | No read replica in prod (`DATABASE_READ_URL` = write URL); use `dbWrite` for read-your-writes if a replica is added |
| Deploy failed | Last lines of the Deploy workflow; `docker service ps osutourney_<app> --no-trunc` |
| 502 from the proxy | Forward hostname is the full name (`osutourney_api`) and NPM is on `proxy_net` |
| 525 from Cloudflare | No certificate for that domain in Nginx Proxy Manager |
| Everyone gets 429 | NPM publishes 80/443 in `ingress` mode ([server-from-scratch](server-from-scratch.md#npm-has-to-see-the-real-peer)) |
| Images do not load | `docker service logs osutourney_cdn`: 401/403 = read token; 502 = Blobgate or S3 |
| Failed background jobs | `GET /dashboard/ops/job-runs?status=failed` or SQL below |
| Qual/match stuck after map | Bancho logs + `GET …/lobbies/:id/autoref` (`awaitingScoreApply`) |
| Bancho down / unhealthy | `docker service ps` + healthcheck; logs; IRC + `OSU_CLIENT_*` on **worker** too |
| Random worker id in prod | Swarm `hostname`; leave `BANCHO_WORKER_ID` unset (live worker exits if random) |
| Helpers drift CI | `pnpm autoreferee:check-helpers` / `pnpm autoreferee:codegen-helpers` |

Health: `GET /health` on API. Bancho: `GET http://<task>:3010/health` (`ok`, `role`, `workerId`, `fake`, `liveLobbies`, `osuFetcher`). Worker: jobs on queue `health` should complete without error.

## Bancho / autoref alerts (log + API)

No external monitoring in the stack: use `docker service ls` / `docker service ps <svc>` and the signals below.

| Signal | Where | Threshold |
|--------|--------|-----------|
| JobRun failed | `GET /dashboard/ops/job-runs?status=failed` or `job_runs` | any `failed` in last 15m |
| `map_finished` without apply | bancho JSON logs `map_finished` then missing `score.apply.applied` | warn if only `fetch_failed` / `no_fetcher` |
| Lobby awaiting score | `GET /dashboard/competition/lobbies/:id/autoref` → `awaitingScoreApply` | age > 15s (`score.apply.timeout_risk` log); lib times out at 20s |
| Bancho / API down | `docker service ls` replicas `< n/n` or `GET /health` failing | >2m |

Worker ids: `./scripts/swarm-bancho-e2e.sh` or `docker exec <cid> … /health` → `workerId` from hostname (`bancho-worker-N`).

```bash
# Bancho structured logs
docker service logs osutourney_bancho 2>&1 | rg 'map_finished|score\.apply|timeout_risk'
```

```sql
select id, "jobName", status, error, "finishedAt"
from job_runs
where status = 'failed'
  and coalesce("finishedAt", "createdAt") > now() - interval '15 minutes'
order by "createdAt" desc
limit 50;
```

## Demo Tournament / Test02 recovery (edition 1006)

Symptom: edition stuck in `screening` after announce; bracket shows a huge
tree (hundreds of Ro32 nodes) before any qualifier lobbies exist; 12 teams
still unassigned.

After deploying the bracket capacity / qual-seeding fix + grandma ops guide:

1. On Screenings / Divisions / the **What's next** strip, press
   **Start the tournament** (calls `begin-competition`). That places the 12
   `Auto A*` leftovers into Main, sets `active`, and starts Main.
2. Matches → **Create qualifier lobbies** (or the strip CTA).
3. Bracket → **Regenerate** (force). Expect capacity **32** with TBD slots
   until qualifier advancement is applied — not a 512-wide first round.

Do not hand-edit `bracket_nodes` in SQL unless regenerating from the UI fails;
prefer force regenerate so signatures stay consistent.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
