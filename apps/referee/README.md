# `@osutourney/referee`

Tauri 2 + Vite desktop referee for match day: remote API/WS for draft, scores,
staff claim, and WBD; **local Bancho IRC** (OS keychain) to send `!mp` commands.

Same mental model as the web `RefereeMatchSheet`, but controls send IRC instead
of only copying commands. This app is **not** the Bancho FSM host (`apps/bancho`
+ `@osutourney/autoreferee`).

## Requirements

- Repo root install (`pnpm install`)
- Node 22+ / pnpm 9+
- Rust toolchain + platform Tauri prerequisites
  ([Tauri prereqs](https://v2.tauri.app/start/prerequisites/))
- Reachable API/WS (defaults to production hosts if env unset)

Optional env (Vite):

```env
VITE_API_URL=https://api.osutourney.com
VITE_WS_URL=https://ws.osutourney.com
```

## Run alone

```bash
pnpm --filter @osutourney/referee dev          # Vite UI only
pnpm --filter @osutourney/referee tauri:dev    # desktop window
```

```bash
pnpm --filter @osutourney/referee test
pnpm --filter @osutourney/referee typecheck
pnpm --filter @osutourney/referee tauri:build
```

## Multi-OS installers

Local / matching host:

| Script | Output |
| --- | --- |
| `tauri:build:win-x64` | NSIS `-setup.exe` (+ updater `.sig`) |
| `tauri:build:linux` | deb + rpm + AppImage |
| `tauri:build:macos` | universal app + dmg (+ `.app.tar.gz` for updater) |

**Downloads:** marketing `/referee` →
[GitHub Releases](https://github.com/osutourney/osutourney/releases)
(pick the installer for your OS).

**Publish:** GitHub Actions → **Referee desktop release** (manual). Attaches the
installers to release `vX.Y.Z`, signs updater artifacts, and refreshes `referee-latest/latest.json`.
Requires CI secrets `TAURI_SIGNING_PRIVATE_KEY` (+ optional password).

Details: [docs/operations/referee-desktop.md](../../docs/operations/referee-desktop.md).

## Behaviour notes

- Auth: osu! OAuth → one-shot `desktopCode` → Bearer + refresh JWT
  (localStorage + OS keychain under Tauri).
- **Local mode:** after sign-in, local UUID tournaments live in the same home
  grid as staff editions (filter: All / Local / OsuTourney). Device-only
  `localStorage` bundles; create teams / mappools / matches and run setup →
  draft → IRC via an in-process draft client — **never** synced to the API or
  web. Export / import JSON (upsert by UUID).
- Edition chrome remaps CSS tokens to the edition brand palette.
- Seasonal atmosphere (snow/wash) only on the staff **home** entry — not inside
  editions or open match tabs.
- Window: undecorated Tauri chrome + brand titlebar; `scrollBarStyle: default`
  so Windows Fluent overlay does not paint the OS accent color.
- Auto-updater on boot: soft dialog (Later until next launch) or hard gate when
  below API `REFEREE_MIN_SUPPORTED_VERSION`.

## Docs

- [Referee desktop ops](../../docs/operations/referee-desktop.md)
- [Bancho / referee surfaces](../../docs/ai/07-bancho-autoreferee.md)

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
