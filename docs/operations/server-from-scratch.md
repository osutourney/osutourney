# Server from scratch (Ubuntu / Debian)

Primary: **Ubuntu 24.04 LTS**. Notes for **Debian 12** are the same unless stated.

## 1. VPS

- Create a VPS with public IPv4 and add your SSH public key (root).
- Point the Cloudflare DNS records (Proxied) at it.

## 2. One script

From your machine, in this repo:

```bash
ssh root@HOST 'bash -s' < scripts/bootstrap.sh
```

`scripts/bootstrap.sh` is idempotent (safe on a live server) and does all of this:

- `deploy` user, UFW (22/80/443), fail2ban, unattended-upgrades.
- Docker Engine, `docker swarm init`, overlay network `osutourney_net`.
- `/opt/osutourney-api` (owner `deploy`), `/opt/osutourney/traefik-dynamic`, `/opt/osutourney/certs`,
  `/var/lib/osutourney/prod` (media).

It never touches existing services, data, certs or secrets, and prints a TODO for whatever is still missing.

## 3. Secrets and registry (once)

```bash
# Cloudflare Origin CA → /opt/osutourney/certs/origin.pem + origin.key (root:root, key 600)

# as deploy:
echo $GHCR_TOKEN | docker login ghcr.io -u USERNAME --password-stdin
cd /opt/osutourney-api
# create deploy/env/usa.env from deploy/env/usa.env.example (owner deploy, mode 600)
```

Add the GitHub Environment `usa` secrets (`HOST`, `SSH_PRIVATE_KEY` for user `deploy`) — see
[github-environments](github-environments.md).

## 4. First deploy

Tag a release, or Actions → Release → `force_all=true` (CI copies the stack and runs
`scripts/deploy.sh <version> all`).

## Checklist

- [ ] UFW allows 22/80/443
- [ ] `docker node ls` shows one manager, `docker network ls` shows `osutourney_net`
- [ ] GHCR login works as `deploy`
- [ ] `usa.env` filled (media path `MEDIA_HOST_PATH`)
- [ ] Origin CA files in `/opt/osutourney/certs`
- [ ] First release deployed and all services `n/n` in `docker service ls`

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
