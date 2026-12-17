#!/usr/bin/env bash
# Print which server apps need rebuild based on package.json version bumps.
# Usage:
#   ./scripts/versioned-apps.sh [--force] [from_ref] [to_ref]
# Env:
#   MODE=apps   (default) space-separated app names
#   MODE=pairs  space-separated app:version for deploy.sh
#   MODE=json   JSON array of {app,version}
# Empty stdout (MODE=apps) = no image rebuilds (deploy may still sync stack).
set -euo pipefail

FORCE=false
ARGS=()
for arg in "$@"; do
  if [[ "${arg}" == "--force" ]]; then
    FORCE=true
  else
    ARGS+=("${arg}")
  fi
done

TO_REF="${ARGS[1]:-HEAD}"
FROM_REF="${ARGS[0]:-}"
MODE="${MODE:-apps}"
APPS=(api ws worker bancho web)

read_version() {
  local ref="$1" app="$2" file="apps/${app}/package.json"
  if [[ "${ref}" == "WORKTREE" || "${ref}" == "HEAD" ]]; then
    if [[ ! -f "${file}" ]]; then
      echo ""
      return 0
    fi
    node -e "const p=require('./${file}'); process.stdout.write(String(p.version||''))"
    return 0
  fi
  local blob
  blob="$(git show "${ref}:${file}" 2>/dev/null || true)"
  if [[ -z "${blob}" ]]; then
    echo ""
    return 0
  fi
  printf '%s' "${blob}" | node -e "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{try{process.stdout.write(String(JSON.parse(s).version||''))}catch{process.stdout.write('')}})"
}

if [[ -z "${FROM_REF}" ]]; then
  if git rev-parse --verify "${TO_REF}^" >/dev/null 2>&1; then
    FROM_REF="${TO_REF}^"
  else
    FORCE=true
  fi
fi

declare -a OUT_APPS=()
declare -A OUT_VER=()

for app in "${APPS[@]}"; do
  new_ver="$(read_version WORKTREE "${app}")"
  if [[ -z "${new_ver}" ]]; then
    new_ver="$(read_version "${TO_REF}" "${app}")"
  fi
  if [[ -z "${new_ver}" ]]; then
    continue
  fi
  if [[ "${FORCE}" == "true" ]]; then
    OUT_APPS+=("${app}")
    OUT_VER["${app}"]="${new_ver}"
    continue
  fi
  old_ver="$(read_version "${FROM_REF}" "${app}")"
  if [[ "${old_ver}" != "${new_ver}" ]]; then
    OUT_APPS+=("${app}")
    OUT_VER["${app}"]="${new_ver}"
  fi
done

case "${MODE}" in
  pairs)
    pairs=()
    for app in "${OUT_APPS[@]}"; do
      pairs+=("${app}:${OUT_VER[${app}]}")
    done
    printf '%s\n' "${pairs[*]}"
    ;;
  json)
    node -e '
      const apps = process.argv.slice(1);
      const out = [];
      for (let i = 0; i < apps.length; i += 2) {
        out.push({ app: apps[i], version: apps[i + 1] });
      }
      process.stdout.write(JSON.stringify(out));
    ' $(for app in "${OUT_APPS[@]}"; do printf '%s %s ' "${app}" "${OUT_VER[${app}]}"; done)
    printf '\n'
    ;;
  *)
    printf '%s\n' "${OUT_APPS[*]}"
    ;;
esac
