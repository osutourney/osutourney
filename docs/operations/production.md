# Production (region `usa`)

Host: `144.217.180.203` (Swarm manager). Stack: **`osutourney`**. Region label: **`usa`** (env + GitHub Environment). One Swarm behind Cloudflare Proxied DNS.

## Backup

`L:\backups\osutourney\20261117\` — [backup-restore.md](./backup-restore.md).

## Live hosts

| Host | Service |
| --- | --- |
| `osutourney.com` / `www.osutourney.com` | `web` (Next.js) |
| `api.osutourney.com` | api |
| `ws.osutourney.com` | ws |
| `cdn.osutourney.com` | `cdn` (nginx → `MEDIA_HOST_PATH`) |
| `cdn.lehenna.com` | `lehenna_cdn` — **not part of the stack** (standalone Swarm service, media in `/var/lib/lehenna`, cert `lehenna-tls.yml` in `/opt/osutourney/traefik-dynamic`). Deploys never touch it. |

Cache: bypass `api` / `ws` / HTML app hosts; cache `cdn.osutourney.com`.

## Secrets / deploy

- Env on manager: `deploy/env/usa.env` (gitignored). Example: `deploy/env/usa.env.example`.
- Deploy: `./scripts/deploy.sh <version> <apps…|all>` (CI runs it on every tag). See [update-deploy](update-deploy.md).
- GitHub Environment **`usa`**: secrets `HOST` + `SSH_PRIVATE_KEY` (user `deploy`).
- Repo **Variables** (not secrets): `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` / `NEXT_PUBLIC_APP_URL` for web image builds.
- Manager tree `/opt/osutourney-api` must be owned by `deploy` — see [github-environments.md](./github-environments.md).

## Not managed by this repo

- `lehenna_cdn` (see above) and everything under `/opt/osutourney/certs` besides `origin.*`.
- No Prometheus/Grafana (removed in 1.1.0); health is Swarm healthchecks + `start-first` rollouts.
- No Postgres read replica: `DATABASE_READ_URL` is derived from `DATABASE_WRITE_URL` in `deploy/stack.yml`.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).

## Speed of pages

- The web server reads the API at `API_INTERNAL_URL` (default `http://api:3000`, inside `osutourney_net`),
  not through Cloudflare. Those reads need `WEB_API_TOKEN` in `deploy/env/usa.env`: without it all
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
