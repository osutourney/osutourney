#!/usr/bin/env bash
# Packs one process into its own image, from what `turbo run build` already compiled.
#   scripts/build-image.sh <api|ws|worker|bancho|web> <image:tag> [docker buildx build options]
# CI (.github/workflows/ci.yml, job `image`) and local builds use this same script.
#
# The label com.osutourney.content identifies what the image was made from: scripts/deploy.sh
# leaves a service on its running image while it does not change.
set -euo pipefail
cd "$(dirname "$0")/.."

app="${1:?usage: build-image.sh <app> <image:tag> [buildx options]}"
image="${2:?usage: build-image.sh <app> <image:tag> [buildx options]}"
shift 2

case "${app}" in
  api | ws | worker | bancho) dockerfile=deploy/server.Dockerfile ;;
  web) dockerfile=deploy/web.Dockerfile ;;
  *) echo "Unknown app: ${app}" >&2; exit 1 ;;
esac

# Turborepo's hash of the build: the files of the app and of every package it uses, and the
# versions of their dependencies. Plus what turns that build into an image.
build_hash="$(pnpm exec turbo run build --filter="@osutourney/${app}" --dry=json \
  | node -e 'const run = JSON.parse(require("fs").readFileSync(0, "utf8"))
      const task = run.tasks.find((t) => t.taskId === process.argv[1])
      if (!task?.hash) process.exit(1)
      console.log(task.hash)' "@osutourney/${app}#build")"
content="$({
  echo "${build_hash}"
  cat "${dockerfile}" "${dockerfile}.dockerignore" scripts/build-image.sh .npmrc
  if [[ "${app}" == web ]]; then
    printf '%s\n' "${NEXT_PUBLIC_API_URL:-}" "${NEXT_PUBLIC_WS_URL:-}" "${NEXT_PUBLIC_APP_URL:-}"
  fi
} | sha256sum | cut -c1-16)"

context=.
if [[ "${app}" != web ]]; then
  # A copy of the workspace with only this app: with node-linker=hoisted, pnpm installs the
  # dependencies of every app even when it is given filters.
  rm -rf ".image/${app}"
  # The copy has test files: left behind, the api tests would run them too.
  trap 'rm -rf ".image/${app}"' EXIT
  pnpm exec turbo prune "@osutourney/${app}" --docker --out-dir=".image/${app}"
  context=".image/${app}/json"
  cp .npmrc "${context}/"
  pnpm --dir "${context}" install --prod --frozen-lockfile --prefer-offline
  # The compiled code of each package of the copy, next to its dependencies.
  for manifest in "${context}"/packages/*/package.json "${context}"/packages/*/*/package.json "${context}"/apps/*/package.json; do
    [[ -f "${manifest}" ]] || continue
    dir="${manifest#"${context}"/}"
    dir="${dir%/package.json}"
    tar -C "${dir}" --exclude=node_modules --exclude=.turbo -cf - . | tar -C "${context}/${dir}" -xf -
  done
fi

docker buildx build --file "${dockerfile}" --tag "${image}" \
  --label "com.osutourney.content=${content}" --provenance=false "$@" "${context}"
echo "✓ ${image} (content ${content})"
