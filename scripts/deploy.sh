#!/usr/bin/env bash
# Deploy on the Swarm manager (single node). CI runs it over SSH from /opt/osutourney-api.
#
#   ./scripts/deploy.sh api:1.12.1 web:1.12.0
#   ./scripts/deploy.sh                 # stack sync only
#   DRY_RUN=1 ./scripts/deploy.sh …
#
# 1. Syncs deploy/stack.yml (each app stays on the tag it is running).
# 2. Runs DB migrations once when api/worker/bancho are part of the release.
# 3. Pulls each release image once, then parallel docker service update --detach.
# 4. Prunes services removed from the stack file (never volumes).
set -euo pipefail

cd "$(dirname "$0")/.."

declare -A VERSION_OF=()
declare -a APPS=()

usage() {
  echo "Usage: ./scripts/deploy.sh [api:1.2.3 web:1.2.3 …]" >&2
  exit 1
}

for arg in "$@"; do
  if [[ "${arg}" != *:* ]]; then
    echo "Expected app:version, got: ${arg}" >&2
    usage
  fi
  app="${arg%%:*}"
  ver="${arg#*:}"
  ver="${ver#v}"
  case "${app}" in
    api|ws|worker|bancho|web) ;;
    *) echo "Unknown app: ${app}" >&2; exit 1 ;;
  esac
  if [[ -z "${ver}" ]]; then
    echo "Missing version for ${app}" >&2
    exit 1
  fi
  VERSION_OF["${app}"]="${ver}"
  APPS+=("${app}")
done

STACK=osutourney
ENV_FILE=deploy/env/usa.env
DRY_RUN="${DRY_RUN:-0}"
if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing ${ENV_FILE} (copy deploy/env/usa.env.example and fill secrets)" >&2
  exit 1
fi
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

IMAGE_REGISTRY="${IMAGE_REGISTRY:-ghcr.io/osutourney}"
IMAGE_REGISTRY="${IMAGE_REGISTRY%/}"

run() {
  if [[ "${DRY_RUN}" == "1" ]]; then
    echo "[dry-run] $*"
  else
    "$@"
  fi
}

services_of() {
  case "$1" in
    api) echo osutourney_api ;;
    ws) echo osutourney_ws ;;
    worker) echo osutourney_worker ;;
    web) echo osutourney_web ;;
    bancho) echo "osutourney_bancho-gateway osutourney_bancho-worker" ;;
    *) echo "Unknown app: $1" >&2; return 1 ;;
  esac
}

replicas_of() {
  local n
  n="$(docker service inspect "$1" --format '{{.Spec.Mode.Replicated.Replicas}}' 2>/dev/null || true)"
  if [[ -n "${n}" && "${n}" -ge 1 ]]; then
    echo "${n}"
  else
    echo 1
  fi
}

current_image() {
  local img
  img="$(docker service inspect "$1" --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}' 2>/dev/null || true)"
  echo "${img%%@*}"
}

current_tag() {
  local img
  img="$(current_image "$1")"
  if [[ "${img}" == *:* ]]; then echo "${img##*:}"; else echo latest; fi
}

wait_idle() {
  local max="${1:-600}"
  local i busy
  for i in $(seq 1 "${max}"); do
    busy="$(docker service ls --filter "label=com.docker.stack.namespace=${STACK}" -q \
      | xargs -r docker service inspect --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}' \
      | grep -cE '^(updating|rollback_started)$' || true)"
    [[ "${busy}" == "0" ]] && return 0
    sleep 1
  done
  echo "Stack still updating after ${max} seconds" >&2
  return 1
}

version_of() {
  echo "${VERSION_OF[$1]}"
}

needs_image_roll() {
  local app svc image
  for app in "${APPS[@]:-}"; do
    [[ -z "${app}" ]] && continue
    image="${IMAGE_REGISTRY}/osutourney-${app}:$(version_of "${app}")"
    for svc in $(services_of "${app}"); do
      [[ "$(current_image "${svc}")" == "${image}" ]] && continue
      return 0
    done
  done
  return 1
}

stack_sync() {
  export WEB_IMAGE_TAG="$(current_tag osutourney_web)"
  export API_IMAGE_TAG="$(current_tag osutourney_api)"
  export WS_IMAGE_TAG="$(current_tag osutourney_ws)"
  export WORKER_IMAGE_TAG="$(current_tag osutourney_worker)"
  export BANCHO_IMAGE_TAG="$(current_tag osutourney_bancho-gateway)"
  local prune=()
  local wait_max="${2:-600}"
  [[ "${1:-}" == "prune" ]] && prune=(--prune)
  echo "→ stack sync ${1:-} (web=${WEB_IMAGE_TAG} api=${API_IMAGE_TAG} ws=${WS_IMAGE_TAG} worker=${WORKER_IMAGE_TAG} bancho=${BANCHO_IMAGE_TAG})"
  run docker stack deploy -c deploy/stack.yml --with-registry-auth --resolve-image never ${prune[@]+"${prune[@]}"} "${STACK}"
  if [[ "${DRY_RUN}" != "1" && "${wait_max}" != "0" ]]; then
    sleep 1
    wait_idle "${wait_max}"
  fi
}

TRAEFIK_DYNAMIC_DIR="${TRAEFIK_DYNAMIC_DIR:-/opt/osutourney/traefik-dynamic}"
mkdir -p "${TRAEFIK_DYNAMIC_DIR}"
run cp deploy/traefik-tls.yml "${TRAEFIK_DYNAMIC_DIR}/osutourney-tls.yml"

if [[ "${DRY_RUN}" != "1" ]] && needs_image_roll; then
  echo "→ skip stack idle wait (will roll images next)"
  stack_sync "" 0
else
  stack_sync "" 90
fi

declare -A PULLED=()
migrate_app=""
for app in api worker bancho; do
  if [[ " ${APPS[*]:-} " == *" ${app} "* ]]; then
    migrate_app="${app}"
    break
  fi
done
if [[ -n "${migrate_app}" ]]; then
  : "${DATABASE_WRITE_URL:?DATABASE_WRITE_URL missing — cannot migrate}"
  migrate_image="${IMAGE_REGISTRY}/osutourney-${migrate_app}:$(version_of "${migrate_app}")"
  echo "→ migrate via ${migrate_image}"
  run docker pull "${migrate_image}" >/dev/null
  PULLED["${migrate_image}"]=1
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if run docker run --rm --network osutourney_net \
      -e DATABASE_WRITE_URL="${DATABASE_WRITE_URL}" \
      "${migrate_image}" bun /app/packages/database/src/migrate.ts; then
      break
    fi
    if [[ "${attempt}" == "10" ]]; then
      echo "Migration failed" >&2
      exit 1
    fi
    echo "migration retry ${attempt} (database may still be restarting)"
    sleep 5
  done
fi

declare -a ROLL_SVCS=()
declare -a ROLL_IMAGES=()

for app in "${APPS[@]:-}"; do
  [[ -z "${app}" ]] && continue
  image="${IMAGE_REGISTRY}/osutourney-${app}:$(version_of "${app}")"
  for svc in $(services_of "${app}"); do
    if [[ "$(current_image "${svc}")" == "${image}" ]]; then
      echo "skip ${svc} (already ${image})"
      continue
    fi
    ROLL_SVCS+=("${svc}")
    ROLL_IMAGES+=("${image}")
  done
done

if ((${#ROLL_IMAGES[@]} > 0)); then
  for image in "${ROLL_IMAGES[@]}"; do
    if [[ -z "${PULLED[${image}]:-}" ]]; then
      echo "→ pull ${image}"
      run docker pull "${image}" >/dev/null
      PULLED["${image}"]=1
    fi
  done
fi

if ((${#ROLL_SVCS[@]} > 0)); then
  for i in "${!ROLL_SVCS[@]}"; do
    svc="${ROLL_SVCS[$i]}"
    image="${ROLL_IMAGES[$i]}"
    parallelism="$(replicas_of "${svc}")"
    echo "→ ${svc} → ${image} (parallelism=${parallelism})"
    if [[ "${DRY_RUN}" == "1" ]]; then
      echo "[dry-run] docker service update --detach --with-registry-auth --image ${image} --update-order start-first --update-parallelism ${parallelism} --update-failure-action rollback ${svc}"
      continue
    fi
    update_ok=0
    for attempt in 1 2 3 4 5; do
      if docker service update \
        --detach \
        --with-registry-auth \
        --image "${image}" \
        --update-order start-first \
        --update-parallelism "${parallelism}" \
        --update-failure-action rollback \
        "${svc}"; then
        update_ok=1
        break
      fi
      echo "service update ${svc} retry ${attempt} (stack sync may still be applying)"
      sleep 1
    done
    if [[ "${update_ok}" != "1" ]]; then
      echo "Failed to start rollout of ${svc}" >&2
      exit 1
    fi
  done
  echo "→ waiting for parallel rollouts to settle"
  wait_idle 600
  roll_failed=0
  for svc in "${ROLL_SVCS[@]}"; do
    state="$(docker service inspect "${svc}" --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}' 2>/dev/null || true)"
    case "${state}" in
      ""|completed) ;;
      rollback_completed|rollback_paused|paused)
        echo "Rollout of ${svc} ended in ${state}; check: docker service ps ${svc} --no-trunc" >&2
        roll_failed=1
        ;;
      *)
        echo "Rollout of ${svc} still in state=${state:-unknown}" >&2
        roll_failed=1
        ;;
    esac
  done
  if [[ "${roll_failed}" != "0" ]]; then
    exit 1
  fi
fi

stack_sync prune 600

if [[ "${DRY_RUN}" != "1" ]]; then
  mkdir -p deploy/releases
  [[ -f deploy/releases/current ]] && cp deploy/releases/current deploy/releases/prev
  {
    echo "api=${VERSION_OF[api]:-$(current_tag osutourney_api)}"
    echo "ws=${VERSION_OF[ws]:-$(current_tag osutourney_ws)}"
    echo "worker=${VERSION_OF[worker]:-$(current_tag osutourney_worker)}"
    echo "bancho=${VERSION_OF[bancho]:-$(current_tag osutourney_bancho-gateway)}"
    echo "web=${VERSION_OF[web]:-$(current_tag osutourney_web)}"
  } > deploy/releases/current
fi

echo "Deployed apps=${APPS[*]:-(stack sync only)}"
