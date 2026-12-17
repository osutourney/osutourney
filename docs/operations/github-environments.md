# GitHub Environments

Release (**GHCR build** + SSH deploy) uses Environment **`usa`** (first region; add `eu`/… later the same way).

## Environment `usa` (deploy only)

| Kind | Name | Purpose |
|------|------|---------|
| Secret | `HOST` | Manager SSH host |
| Secret | `SSH_PRIVATE_KEY` | Private key for OS user **`deploy`** |

## Repository variables (web image build)

`_build-image.yml` does not use Environment `usa`. Set these as **repository Variables** (not Secrets):

| Variable | Example |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | `https://api.osutourney.com` |
| `NEXT_PUBLIC_WS_URL` | `https://ws.osutourney.com` |
| `NEXT_PUBLIC_APP_URL` | `https://osutourney.com` |

## Repository secrets (Referee desktop)

| Secret | Purpose |
|--------|---------|
| `TAURI_SIGNING_PRIVATE_KEY` | Updater signing private key (required for desktop release) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Optional password for that key |

## Clean-repo checklist

Before the first push to `main` on a recreated remote (orphan commit forces all
server images once):

1. Environment **`usa`**: `HOST`, `SSH_PRIVATE_KEY`
2. Repository Variables for `NEXT_PUBLIC_*`
3. `TAURI_SIGNING_*` if you will run Referee desktop release
4. Manager: `docker login ghcr.io`, `deploy/env/usa.env` present

If deploy secrets are missing, use Release `skip_deploy=true` or disable Actions
until ready.

## Manager layout

| Path | Owner | Notes |
|------|-------|-------|
| `/opt/osutourney-api` | `deploy:deploy` | Actions SCP + SSH as `deploy` |
| `/opt/osutourney-api/deploy/env/*.env` | `deploy`, mode `600` | Never overwritten by Release SCP |
| `/opt/osutourney/traefik-dynamic` | `deploy:deploy` | `deploy.sh` copies only `osutourney-tls.yml` (siblings like `lehenna-tls.yml` stay) |
| `/opt/osutourney/certs` | `root`, readable | Origin CA / LE material (Traefik bind-mount) |
| `deploy` user | group `docker` | `docker stack deploy` / service update |

Do **not** leave `/opt/osutourney-api/deploy` owned by `root` (manual root deploys break SCP with `Permission denied` / non-executable dirs).

```bash
# one-shot repair on manager
chown -R deploy:deploy /opt/osutourney-api /opt/osutourney/traefik-dynamic
chmod -R u+rwX /opt/osutourney-api/deploy /opt/osutourney-api/scripts
chmod 700 /opt/osutourney-api/deploy/env
chmod 600 /opt/osutourney-api/deploy/env/*.env
```

GHCR pull on manager (read-only PAT):

```bash
echo $GHCR_TOKEN | docker login ghcr.io -u <github-user> --password-stdin
```

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
