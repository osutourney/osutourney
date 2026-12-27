#!/usr/bin/env bash
# Daily copy of PostgreSQL to S3, through Blobgate. Installed on the server as
# /usr/local/sbin/osutourney-backup and started by osutourney-backup.timer
# (docs/operations/backup-restore.md).
#
# Every copy replaces the one with the same name, so there are never more than eight files:
#   daily/<weekday>.dump   last 7 days
#   monthly.dump           first day of the month (or: osutourney-backup monthly)
# The token in /etc/osutourney-backup.token can only write in the app `osutourney-backups`.
set -euo pipefail
umask 077

TOKEN_FILE=/etc/osutourney-backup.token
URL=http://blobgate:2563/v1/apps/osutourney-backups/objects

dir="$(mktemp -d)"
trap 'rm -rf "${dir}"' EXIT

postgres="$(docker ps -q -f name=osutourney_postgres -f health=healthy | head -1)"
[[ -n "${postgres}" ]] || { echo "✗ PostgreSQL is not running" >&2; exit 1; }

docker exec "${postgres}" pg_dump -U osutourney -d osutourney -Fc >"${dir}/db.dump"
# Read it from start to end before it replaces a good copy.
docker exec -i "${postgres}" pg_restore -f - <"${dir}/db.dump" | grep -c '^COPY public\.' >"${dir}/tables" || true
tables="$(cat "${dir}/tables")"
((tables >= 40)) || { echo "✗ The dump has only ${tables} tables; nothing was replaced" >&2; exit 1; }

printf 'header = "Authorization: Bearer %s"\n' "$(cat "${TOKEN_FILE}")" >"${dir}/curl.cfg"
upload() {
  docker run --rm --user 0 --network proxy_net -v "${dir}:/backup:ro" curlimages/curl:8.11.1 \
    -sS --fail --retry 5 --retry-all-errors --retry-delay 10 -o /dev/null \
    -K /backup/curl.cfg -H 'Content-Type: application/octet-stream' -T /backup/db.dump "${URL}/$1"
  echo "✓ $1: ${tables} tables, $(stat -c %s "${dir}/db.dump") bytes"
}

upload "daily/$(LC_ALL=C date +%A | tr '[:upper:]' '[:lower:]').dump"
if [[ "$(date +%d)" == 01 || "${1:-}" == monthly ]]; then upload monthly.dump; fi
