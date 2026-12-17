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
