# Changelog

## 1.13.0

- Referee desktop: local editions (offline tournaments, mappools, lobbies and matches).
- Web: dashboard and portal UX refactor; removed unused legacy components (lobby panels, sheet overview/lineup editors, JSON inspector, domain hint, map-slots editor) and ~1,100 lines of dead CSS.
- Referee: removed unused legacy draft-slot select and manual-score dialog.
- Competition: removed unused `draft-order` domain module.
- All server apps and the desktop referee share version 1.13.0.

## 1.12.0

Baseline cut after monorepo release simplification:

- Server deploy: push to `main` rebuilds only apps whose `package.json` version bumped
  (`scripts/versioned-apps.sh` → GHCR → `deploy.sh app:ver …`).
- Global git tags `v*` are for changelog cuts and Referee desktop Releases only
  (stable updater channel remains `referee-latest` / `latest.json`).
- Per-app image tags; `deploy/releases/current` records `api=…` / `web=…` lines.
