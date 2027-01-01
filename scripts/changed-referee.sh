#!/usr/bin/env bash
# Exit 0 and print "yes" when referee package.json version changed since the
# previous global v* tag that published referee (or yes if none / force path).
# Usage: ./scripts/changed-referee.sh [from_ref] [to_ref]
set -euo pipefail

TO_REF="${2:-HEAD}"
FROM_REF="${1:-}"

read_version() {
  local ref="$1"
  local file="apps/referee/package.json"
  if [[ "${ref}" == "WORKTREE" ]]; then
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
  # The release of the current version is usually tagged already: compare with the one before.
  current="v$(read_version WORKTREE)"
  FROM_REF="$(git tag -l 'v*' --sort=-v:refname | grep -vFx "${current}" | head -n1 || true)"
fi

if [[ -z "${FROM_REF}" ]]; then
  echo "yes"
  exit 0
fi

old="$(read_version "${FROM_REF}")"
new="$(read_version WORKTREE)"
if [[ -z "${new}" ]]; then
  new="$(read_version "${TO_REF}")"
fi

if [[ -n "${new}" && "${old}" != "${new}" ]]; then
  echo "yes"
else
  echo "no"
fi
