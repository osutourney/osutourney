# Changelog

## 1.14.0

- Web UX simplification across forms, flows and settings: compact Section → PropGrid layouts, help behind a "?" hint, steppers / segmented controls / chip toggles instead of long inputs, one save bar shown only when there are changes, and advanced options collapsed by default.
- Web: round detail and rounds list, registration (choose a path, then one form, with image pickers), edition setup wizard (footer submit), mappool dialogs and user settings (single page instead of tabs) rebuilt on that pattern.
- Web: edition / tournament card redesigned (tall banner, large icon, plain-text facts, staff avatar stack, phase + Details bar), shared by the directory, dashboard, my tourneys and my teams.
- API: edition and directory cards send `staff` + `staff_count` (all staff ranked host → co-host → … via `rankStaffForCard`, up to 12) instead of `hosts` / `participants`; the directory no longer queries players per card.
- Web: list filter selects always show the active value, and the directory keeps previous results while a filter loads.
- UI kit: `OptionCards`, `ImagePicker`, `sr-only` utility; `CardActionBar` no longer clips the phase dot.
- Referee desktop: local edition editor, IRC connection dialog and rules panel moved to the compact form pattern.
- Tests: updated stale `site-theme` and autoreferee failover tests to the current contracts.
- All server apps and the desktop referee share version 1.14.0.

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
