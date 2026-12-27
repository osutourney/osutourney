#!/usr/bin/env bash
# Swarm Bancho E2E (ops): affinity health + failover reattach check.
# Run on the Swarm manager after stack is up. Does not need GitHub secrets.
set -euo pipefail

STACK="${STACK:-osutourney}"
SERVICE_WORKER="${STACK}_bancho-worker"
SERVICE_GATEWAY="${STACK}_bancho-gateway"
HEALTH_PORT="${BANCHO_HEALTH_PORT:-3010}"

echo "== swarm bancho e2e =="

if ! docker service ls --format '{{.Name}}' | grep -qx "${SERVICE_WORKER}"; then
  echo "missing service ${SERVICE_WORKER}"
  exit 1
fi

echo "-- worker tasks / health --"
mapfile -t TASKS < <(docker service ps "${SERVICE_WORKER}" --filter desired-state=running -q)
if [[ "${#TASKS[@]}" -lt 1 ]]; then
  echo "no running bancho-worker tasks"
  exit 1
fi

declare -A SEEN_IDS=()
for task in "${TASKS[@]}"; do
  cid="$(docker inspect -f '{{.Status.ContainerStatus.ContainerID}}' "${task}" 2>/dev/null || true)"
  if [[ -z "${cid}" ]]; then
    echo "task ${task}: no container id yet"
    continue
  fi
  body="$(docker exec "${cid}" bun -e "fetch('http://127.0.0.1:${HEALTH_PORT}/health').then(async (r)=>{console.log(await r.text()); process.exit(r.ok?0:1)}).catch((e)=>{console.error(e); process.exit(1)})")"
  echo "task ${task}: ${body}"
  wid="$(printf '%s' "${body}" | python3 -c 'import json,sys; j=json.load(sys.stdin); assert j.get("ok") and j.get("workerId"); print(j["workerId"])')"
  if [[ -z "${wid}" ]]; then
    echo "invalid health payload"
    exit 1
  fi
  if [[ -n "${SEEN_IDS[$wid]:-}" ]]; then
    echo "duplicate workerId ${wid}"
    exit 1
  fi
  SEEN_IDS["${wid}"]=1
  if [[ "${wid}" != host-bancho-worker-* && "${wid}" != bancho-worker-* && "${wid}" != *bancho-worker* ]]; then
    echo "warn: unexpected workerId shape: ${wid} (expected hostname-based)"
  fi
done

echo "-- gateway health --"
GATES="$(docker service ps "${SERVICE_GATEWAY}" --filter desired-state=running -q | head -1)"
if [[ -n "${GATES}" ]]; then
  gcid="$(docker inspect -f '{{.Status.ContainerStatus.ContainerID}}' "${GATES}" 2>/dev/null || true)"
  if [[ -n "${gcid}" ]]; then
    docker exec "${gcid}" bun -e "fetch('http://127.0.0.1:${HEALTH_PORT}/health').then(async (r)=>{console.log(await r.text()); process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
  fi
fi

echo "-- failover: force one worker task recreate --"
BEFORE_REPLICAS="$(docker service inspect "${SERVICE_WORKER}" --format '{{.Spec.Mode.Replicated.Replicas}}')"
docker service update --force "${SERVICE_WORKER}" >/dev/null
echo "forced update on ${SERVICE_WORKER}; waiting for tasks..."
sleep 20

mapfile -t TASKS2 < <(docker service ps "${SERVICE_WORKER}" --filter desired-state=running -q)
ok=0
for task in "${TASKS2[@]}"; do
  cid="$(docker inspect -f '{{.Status.ContainerStatus.ContainerID}}' "${task}" 2>/dev/null || true)"
  [[ -z "${cid}" ]] && continue
  if docker exec "${cid}" bun -e "fetch('http://127.0.0.1:${HEALTH_PORT}/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    ok=$((ok + 1))
  fi
done
echo "healthy workers after force: ${ok} (replicas=${BEFORE_REPLICAS})"
if [[ "${ok}" -lt 1 ]]; then
  echo "failover health check failed"
  exit 1
fi

echo "-- logs: look for reattach / worker id --"
docker service logs "${SERVICE_WORKER}" --tail 80 2>&1 | grep -E 'worker id resolved|reattached|failover_resume|hostname' || true

echo "OK: swarm bancho e2e basic checks passed"
echo "Manual (with IRC creds): start_auto_ref on a lobby, kill a task mid-match, assert same externalId + reattached:true"
