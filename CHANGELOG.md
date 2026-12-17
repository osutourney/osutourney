# Changelog

## 1.12.0

Baseline cut after monorepo release simplification:

- Server deploy: push to `main` rebuilds only apps whose `package.json` version bumped
  (`scripts/versioned-apps.sh` → GHCR → `deploy.sh app:ver …`).
- Global git tags `v*` are for changelog cuts and Referee desktop Releases only
  (stable updater channel remains `referee-latest` / `latest.json`).
- Per-app image tags; `deploy/releases/current` records `api=…` / `web=…` lines.
