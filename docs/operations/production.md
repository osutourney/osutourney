# Production (region `usa`)

Single-node Swarm, stack **`osutourney`**, behind Cloudflare (Proxied) and Nginx Proxy Manager. Region label: **`usa`**.

## Backup

`L:\backups\osutourney\20261117\` — [backup-restore.md](./backup-restore.md).

## Live hosts

| Host | Service in `proxy_net` |
| --- | --- |
| `osutourney.com` / `www.osutourney.com` | `osutourney_web:3000` |
| `api.osutourney.com` | `osutourney_api:3000` |
| `ws.osutourney.com` | `osutourney_ws:3001` |
| `cdn.osutourney.com` | `osutourney_cdn:80` (nginx → Blobgate) |

Cache: bypass `api` / `ws` / HTML app hosts; cache `cdn.osutourney.com`.

PostgreSQL, Redis, discord and bancho are only in `osutourney_internal`. Nothing publishes ports.

## Secrets / deploy

- Everything is in the GitHub environment `production`; no code or secrets files stay on the server.
- Deploy: push to `main` — [update-deploy](update-deploy.md). Setup: [server-from-scratch](server-from-scratch.md).

## Not managed by this repo

- Nginx Proxy Manager, Portainer, Blobgate and the server backups.
- No Prometheus/Grafana (removed in 1.1.0); health is Swarm healthchecks + `start-first` rollouts.
- No Postgres read replica: `DATABASE_READ_URL` is derived from `DATABASE_WRITE_URL` in `docker-stack.yml`.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).

## Speed of pages

- The web server reads the API at `API_INTERNAL_URL` (default `http://osutourney_api:3000`, inside `osutourney_internal`),
  not through Cloudflare. Those reads need `WEB_API_TOKEN` in `PRODUCTION_ENV`: without it all
  visitors share one anonymous limit of 60 requests per minute.
- Discord answers are cached in each API process (`StaleCache`, guilds of a user 1 min fresh, 5 min at
  most) and time out after 5 s: never call Discord uncached from a request the dashboard waits for.
- From Mexico a request on an open connection takes about 125 ms before the API does anything: count
  round trips first, then queries.
- What a public edition page costs the browser: the session and the staging status. The sidebar, the
  sheet and its data come rendered (`features/site/edition-portal-layout.tsx` receives them from the
  server layout); do not add a `useQuery` there without initial data.
- The session question leaves from `<head>` (`features/auth/early-session.ts`), before the scripts load.
  Without session cookies the API answers `code: "NO_SESSION"` and the client does not try to renew.
- Menus use `PrefetchLink` (loads the page on hover); a plain `<Link>` asks for every entry at once.
- socket.io loads when a page joins a room, and connects by WebSocket directly.
- Tournament cards are read in batch (`buildTournamentCards`): never add a query per card.
