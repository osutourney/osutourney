#!/usr/bin/env bash
# Runs on the Swarm manager. .github/workflows/deploy.yml copies this folder to a temporary
# directory over SSH, runs it and deletes it: no code or secrets stay on the server.
#
# Needs next to it: docker-stack.yml, deploy/cdn.conf.template, apps/bancho/package.json and
# production.env (secret PRODUCTION_ENV).
#   IMAGE_TAG     sha-<commit> to deploy (required)
#   ROLL_BANCHO   true = move bancho too, even without a new version
# A service whose new image has the same content as the running one is left alone.
#   DATA_ONLY     true = only PostgreSQL and Redis, to restore a dump before the first deploy
#   GHCR_USER     with the file ghcr-token: pull private images
set -euo pipefail
cd "$(dirname "$0")/.."

STACK=osutourney
KEEP_IMAGES=5
KEEP_DUMPS=3
SERVICES=(cdn web api ws worker discord ratings bancho-gateway bancho-worker)
APPS=(web api ws worker bancho)

fail() { echo "✗ $*" >&2; exit 1; }

[[ "${IMAGE_TAG:-}" =~ ^sha-[0-9a-f]{40}$ ]] || fail "IMAGE_TAG must be sha-<full commit>, got: ${IMAGE_TAG:-nothing}"
[[ -s production.env ]] || fail "production.env is empty: load the secret PRODUCTION_ENV"
wanted_tag="${IMAGE_TAG}"

exec 9>"/tmp/${STACK}-deploy.lock"
flock -n 9 || fail "Another deploy is running"

set -a
# shellcheck disable=SC1091
source production.env
set +a
: "${DATABASE_WRITE_URL:?missing in PRODUCTION_ENV}"
export IMAGE_REGISTRY="${IMAGE_REGISTRY:-ghcr.io/osutourney}"
export IMAGE_TAG="${wanted_tag}"
CDN_CONF_HASH="$(sha256sum deploy/cdn.conf.template | cut -c1-12)"
export CDN_CONF_HASH

# Registry login only for this run, outside the settings of the user.
if [[ -s ghcr-token ]]; then
  export DOCKER_CONFIG="${PWD}/.docker"
  docker login "${IMAGE_REGISTRY%%/*}" -u "${GHCR_USER:?}" --password-stdin <ghcr-token >/dev/null
fi

inspect() { docker service inspect "${STACK}_$1" --format "$2" 2>/dev/null || true; }
image_of() { local image; image="$(inspect "$1" '{{.Spec.TaskTemplate.ContainerSpec.Image}}')"; echo "${image%%@*}"; }
new_image() { echo "${IMAGE_REGISTRY}/osutourney-$1:${IMAGE_TAG}"; }

# What each service runs now. Replaced below with the new images, once they are pulled.
WEB_IMAGE="$(new_image web)"
API_IMAGE="$(new_image api)"
WS_IMAGE="$(new_image ws)"
WORKER_IMAGE="$(new_image worker)"
BANCHO_IMAGE="$(new_image bancho)"
WEB_CONTENT="" API_CONTENT="" WS_CONTENT="" WORKER_CONTENT=""
BANCHO_VERSION="$(sed -n 's/^  "version": "\(.*\)".*/\1/p' apps/bancho/package.json | head -1)"
[[ -n "${BANCHO_VERSION}" ]] || fail "No version in apps/bancho/package.json"
export WEB_IMAGE API_IMAGE WS_IMAGE WORKER_IMAGE BANCHO_IMAGE BANCHO_VERSION
export WEB_CONTENT API_CONTENT WS_CONTENT WORKER_CONTENT

# --resolve-image changed: services whose tag did not change keep their exact image, so a new
# build of postgres:16-alpine upstream never restarts the database in the middle of a deploy.
stack_deploy() {
  docker stack deploy --with-registry-auth --detach=true --resolve-image changed "$@" "${STACK}"
}

# First time: the database alone, with every app at 0 replicas until it is migrated.
if [[ -z "$(image_of postgres)" ]]; then
  echo "→ first deploy: PostgreSQL and Redis"
  awk '/^  [a-z][a-z-]*:$/ { data = ($1 == "postgres:" || $1 == "redis:") }
       !data { sub(/^      replicas: [0-9]+$/, "      replicas: 0") } { print }' docker-stack.yml >docker-stack.data.yml
  stack_deploy -c docker-stack.data.yml
fi
if [[ "${DATA_ONLY:-}" == true ]]; then
  echo "✓ PostgreSQL and Redis are up; nothing else was changed"
  exit 0
fi

echo "→ pull ${IMAGE_TAG}"
pulls=()
for app in "${APPS[@]}"; do
  docker pull -q "$(new_image "${app}")" &
  pulls+=($!)
done
for pid in "${pulls[@]}"; do wait "${pid}"; done

# A service stays on its image while the content of the new one is the same.
for app in web api ws worker; do
  key="${app^^}"
  content="$(docker image inspect "$(new_image "${app}")" --format '{{index .Config.Labels "com.osutourney.content"}}')"
  [[ -n "${content}" ]] || fail "$(new_image "${app}") has no content label: build it with scripts/build-image.sh"
  printf -v "${key}_CONTENT" '%s' "${content}"
  running_content="$(inspect "${app}" '{{index .Spec.Labels "com.osutourney.content"}}')"
  running_replicas="$(inspect "${app}" '{{.Spec.Mode.Replicated.Replicas}}')"
  if [[ "${running_replicas:-0}" != 0 && "${running_content}" == "${content}" ]]; then
    printf -v "${key}_IMAGE" '%s' "$(image_of "${app}")"
  fi
done
# bancho keeps its image until its version changes.
running_version="$(inspect bancho-gateway '{{index .Spec.Labels "com.osutourney.version"}}')"
running_replicas="$(inspect bancho-gateway '{{.Spec.Mode.Replicated.Replicas}}')"
# 0 replicas = the first deploy never got past the database.
if [[ "${running_replicas:-0}" != 0 && "${running_version}" == "${BANCHO_VERSION}" && "${ROLL_BANCHO:-}" != true ]]; then
  BANCHO_IMAGE="$(image_of bancho-gateway)"
fi

# A copy on the server of the database as it was before these migrations; the daily one in S3
# (scripts/backup.sh) can be a day old. The last KEEP_DUMPS stay.
postgres="$(docker ps -q -f "name=${STACK}_postgres" -f health=healthy | head -1)"
if [[ -n "${postgres}" ]]; then
  echo "→ backup"
  dumps="${HOME}/${STACK}-backups"
  (umask 077; mkdir -p "${dumps}"
   docker exec "${postgres}" pg_dump -U "${POSTGRES_USER:-osutourney}" -d "${POSTGRES_DB:-osutourney}" -Fc \
     >"${dumps}/partial" && mv "${dumps}/partial" "${dumps}/before-${IMAGE_TAG}.dump") \
    || fail "The backup failed; nothing was migrated"
  ls -1t "${dumps}"/before-*.dump | tail -n "+$((KEEP_DUMPS + 1))" | xargs -r rm -f
fi

echo "→ migrate"
for attempt in {1..12}; do
  docker run --rm --network osutourney_internal -e DATABASE_WRITE_URL \
    "$(new_image api)" bun /app/packages/database/src/migrate.ts && break
  [[ "${attempt}" == 12 ]] && fail "Migration failed; the apps were not touched"
  echo "  retry ${attempt} (the database may still be starting)"
  sleep 5
done

echo "→ stack"
for image in "${WEB_IMAGE}" "${API_IMAGE}" "${WS_IMAGE}" "${WORKER_IMAGE}" "${BANCHO_IMAGE}"; do
  echo "  ${image#"${IMAGE_REGISTRY}"/}"
done
stack_deploy --prune -c docker-stack.yml

# Every service at its replica count and no update in progress. A failed update is rolled
# back by Swarm (failure_action), which the checks below turn into a failed deploy.
settled() {
  local ids states
  ids="$(docker stack services -q "${STACK}")"
  # shellcheck disable=SC2086
  states="$(docker service inspect ${ids} --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}')"
  grep -qE '^(updating|rollback_started)$' <<<"${states}" && return 1
  docker stack services "${STACK}" --format '{{.Replicas}}' \
    | awk '{ split($1, n, "/"); if (n[1] != n[2]) bad = 1 } END { exit bad }'
}
echo "→ waiting for the services"
deadline=$((SECONDS + 600))
sleep 5
until settled && sleep 2 && settled; do
  if ((SECONDS > deadline)); then
    docker stack services "${STACK}"
    fail "Not ready after 10 minutes. On the server: docker service ps <service> --no-trunc"
  fi
  sleep 2
done

for service in "${SERVICES[@]}"; do
  case "${service}" in
    cdn) expected="" ;;
    web) expected="${WEB_IMAGE}" ;;
    api) expected="${API_IMAGE}" ;;
    ws) expected="${WS_IMAGE}" ;;
    worker | discord | ratings) expected="${WORKER_IMAGE}" ;;
    bancho-*) expected="${BANCHO_IMAGE}" ;;
  esac
  state="$(inspect "${service}" '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}')"
  image="$(image_of "${service}")"
  if [[ -n "${state}" && "${state}" != completed ]] || [[ -n "${expected}" && "${image}" != "${expected}" ]]; then
    fail "${service} was rolled back to ${image}. On the server: docker service logs ${STACK}_${service}"
  fi
done

# Old images. Docker refuses to delete the ones in use, such as the one bancho stays on.
# `server` is the image api, ws, worker and bancho shared before each had its own.
for name in "${APPS[@]}" server; do
  docker image ls "${IMAGE_REGISTRY}/osutourney-${name}" --format '{{.Repository}}:{{.Tag}}' \
    | { grep -v ':<none>$' || true; } | tail -n "+$((KEEP_IMAGES + 1))" \
    | while read -r image; do docker image rm "${image}" >/dev/null 2>&1 || true; done
done

echo "✓ deployed ${IMAGE_TAG}"
