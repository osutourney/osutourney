# Server from scratch

Requirements on the server: Docker in Swarm mode, Nginx Proxy Manager (NPM) on the attachable overlay network
`proxy_net`, [Blobgate](https://github.com/lehenna/blobgate) on that same network, and SSH over a private
network. SSH and the admin panels stay closed to the internet; only 80 and 443 are public.

## 1. Deploy user

As an administrator of the server (a user in the `docker` group is equivalent to root):

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
sudo install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
```

On your PC, create a key only for this (press Enter twice: no passphrase) and get the identity of the server:

```bash
ssh-keygen -t ed25519 -C osutourney-deploy -f osutourney-deploy
ssh-keyscan -t ed25519 <tailscale-ip>
```

Add the content of `osutourney-deploy.pub` to `/home/deploy/.ssh/authorized_keys` on the server (owner `deploy`, mode 600).

Two things to check on the server:

- **Tailscale SSH off** (`sudo tailscale set --ssh=false`). When it is on it answers port 22 itself, ignores the keys and
  rejects `tag:ci` ("tailnet policy does not permit you to SSH to this node"). First make sure your own key is in
  `authorized_keys`.
- **Docker ignores UFW** for the ports it publishes, so the panels (NPM 81, Portainer 9443) are public even if UFW says
  otherwise. On `ovh-node-01` the unit `docker-admin-ports.service` drops them on the public interface
  (chain `DOCKER-USER`). Test from outside with the public IP.

## 2. Tailscale

In the admin console:

1. **Access controls**: define the tag and let it reach only SSH of the server. If your policy still has the default rule
   that allows everything, `tag:ci` can reach the whole tailnet: restrict that rule to your members.

```json
"tagOwners": { "tag:ci": ["autogroup:admin"] },
"grants": [
  { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
  { "src": ["tag:ci"], "dst": ["<tailscale-ip>"], "ip": ["tcp:22"] }
]
```

2. **Settings → OAuth clients** (Trust credentials): new client with write access to **Auth Keys** and the tag `tag:ci`.

## 3. GitHub

Settings → Environments → new environment **`production`**, with *Deployment branches* limited to `main`. Its secrets:

| Secret | Value |
|---|---|
| `TS_OAUTH_CLIENT_ID` | Client ID of the OAuth client |
| `TS_OAUTH_SECRET` | Its secret |
| `SSH_HOST` | Tailscale IP of the server |
| `SSH_PRIVATE_KEY` | Whole content of the file `osutourney-deploy` |
| `SSH_KNOWN_HOSTS` | The line printed by `ssh-keyscan` |
| `PRODUCTION_ENV` | [`deploy/env/production.env.example`](../../deploy/env/production.env.example), filled in, as one secret |

Repository variables (public, baked into the web image): `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, `NEXT_PUBLIC_APP_URL`.
`GITHUB_TOKEN` is automatic: GHCR needs no secret.

Protect `main`: pull request, one approval and the checks `image (server)`, `image (web)` and `checks` required. Whoever
can push to `main` can deploy and read those secrets through a workflow.

### Starting the repository again

- Deleting the repository deletes its secrets, variables, environments and releases. **Keep `TAURI_SIGNING_PRIVATE_KEY` and
  its password**: GitHub does not show them, and without that same key the desktop apps already installed cannot update.
- Desktop downloads and updates come from the releases (`v*`, `referee-latest`): publish the desktop app again.
- Packages in GHCR belong to the organization and survive. Delete the old `osutourney-*` ones, or the new repository gets
  `denied` when it pushes to a package of the old one.

### PRODUCTION_ENV

Without these the deploy or the apps do not start:

| Key | |
|---|---|
| `POSTGRES_PASSWORD` | New: `openssl rand -hex 24` |
| `DATABASE_WRITE_URL` | `postgres://osutourney:<that password>@osutourney_postgres:5432/osutourney` |
| `JWT_SECRET` | `openssl rand -hex 32`, or the current one to keep sessions |
| `TOKEN_ENCRYPTION_KEY` | `openssl rand -base64 32`. **With data from another server, the same one as there**: without it the stored OAuth and IRC credentials cannot be read |
| `BLOBGATE_WRITE_TOKEN`, `BLOBGATE_READ_TOKEN` | [media-storage](media-storage.md#blobgate-setup) |

Without these a feature is missing: `WEB_API_TOKEN` (`openssl rand -hex 32`; without it pages arrive empty under load),
`DISCORD_*` and `OSU_*` (sign-in, bot and matches), `PADDLE_*` and `BILLING_PRICE_EDITION_*` (edition credits). The rest have valid
values in the example.

Bash reads the content: put values with spaces or symbols such as `$ & ; #` in single quotes. Keep a copy in your password
manager, because GitHub does not show it again.

## 4. Data of a previous server (optional)

Before the first full deploy, so the migrations run on top of it. Run the workflow with `data_only`, then on the server:

```bash
gunzip -c osutourney.sql.gz | docker exec -i $(docker ps -qf name=osutourney_postgres) \
  psql -v ON_ERROR_STOP=1 -U osutourney -d osutourney
```

Files: [media-storage](media-storage.md#move-files-from-another-server).

## 5. First deploy

Actions → Deploy → Run workflow. PostgreSQL and Redis start first, then the migrations, then the apps.

## 6. Nginx Proxy Manager

One proxy host per row, scheme `http`:

| Domain | Forward hostname | Port | Notes |
|---|---|---|---|
| `osutourney.com`, `www.osutourney.com` | `osutourney_web` | 3000 | |
| `api.osutourney.com` | `osutourney_api` | 3000 | |
| `ws.osutourney.com` | `osutourney_ws` | 3001 | Turn on **Websockets Support** |
| `cdn.osutourney.com` | `osutourney_cdn` | 80 | |

SSL: upload the Cloudflare Origin CA certificate (`osutourney.com`, `*.osutourney.com`) as a custom
certificate, and turn on **Force SSL**, **HTTP/2** and **HSTS**. Cloudflare stays Proxied in Full (strict); a 525 from
Cloudflare means NPM has no certificate for that domain.

### NPM has to see the real peer

The API counts anonymous requests per IP. If NPM publishes its ports in `ingress` mode, Swarm hides the address and
**all visitors share one limit of 60 requests per minute**. Check it:

```bash
docker service inspect proxy_npm --format '{{json .Endpoint.Ports}}'
```

80 and 443 must say `"PublishMode":"host"`. In the stack of NPM that is `mode: host` in the long syntax of `ports`.

## Checklist

- [ ] `docker stack services osutourney` shows every service complete
- [ ] `https://api.osutourney.com/health` answers
- [ ] An image uploaded in the dashboard opens from `cdn.osutourney.com`
- [ ] The daily copy of PostgreSQL runs ([backup-restore](backup-restore.md#daily-backup))

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
