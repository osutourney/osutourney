#!/usr/bin/env bash
# Prepare an Ubuntu/Debian host for the single-node Swarm deploy. Idempotent: safe to
# re-run on a live server (it never touches existing services, data, certs or secrets).
#
#   ssh root@HOST 'bash -s' < scripts/bootstrap.sh
#
# Afterwards (once): fill deploy/env/usa.env, `docker login ghcr.io` as deploy,
# put the Cloudflare Origin CA files in /opt/osutourney/certs, then tag a release
# (CI runs scripts/deploy.sh <version> all).
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run as root: ssh root@HOST 'bash -s' < scripts/bootstrap.sh" >&2
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive

BASE=/opt/osutourney-api

apt-get update -y
apt-get install -y ca-certificates curl gnupg ufw fail2ban unattended-upgrades

if ! id deploy &>/dev/null; then
  adduser --disabled-password --gecos "" deploy
fi

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

if ! command -v docker >/dev/null 2>&1; then
  OS_ID="$(. /etc/os-release && echo "${ID}")"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${OS_ID}/gpg" | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/${OS_ID} $(. /etc/os-release && echo "${VERSION_CODENAME}") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
fi
usermod -aG docker deploy
systemctl enable --now docker

if [[ "$(docker info --format '{{.Swarm.LocalNodeState}}')" != "active" ]]; then
  docker swarm init
fi
if ! docker network inspect osutourney_net >/dev/null 2>&1; then
  docker network create --driver overlay --attachable osutourney_net
fi

# Directories (existing ones keep their data; media owner is left alone).
install -d -o deploy -g deploy "${BASE}" "${BASE}/deploy" "${BASE}/deploy/releases" "${BASE}/scripts"
install -d -o deploy -g deploy -m 700 "${BASE}/deploy/env"
install -d -o deploy -g deploy /opt/osutourney/traefik-dynamic
install -d -m 755 /opt/osutourney /opt/osutourney/certs
mkdir -p /var/lib/osutourney/prod

echo
echo "Host ready."
[[ -f "${BASE}/deploy/env/usa.env" ]] || echo "TODO: create ${BASE}/deploy/env/usa.env from deploy/env/usa.env.example (mode 600, owner deploy)"
[[ -f /opt/osutourney/certs/origin.pem ]] || echo "TODO: Cloudflare Origin CA → /opt/osutourney/certs/origin.pem + origin.key"
sudo -u deploy grep -q ghcr.io /home/deploy/.docker/config.json 2>/dev/null || echo "TODO: as deploy: echo \$GHCR_TOKEN | docker login ghcr.io -u <user> --password-stdin"
echo "Then tag a release (v*) or run Release → CI deploys with scripts/deploy.sh <version> all"
