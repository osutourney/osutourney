# Referee desktop (`apps/referee`)

Tauri 2 + Vite client for match-day refereeing (remote API/WS + local Bancho IRC).
Product scope: [docs/ai/07-bancho-autoreferee.md](../ai/07-bancho-autoreferee.md).

**Local mode** (signed-in only): UUID tournaments stored on-device
(`localStorage`), listed in the same staff home grid with an All / Local /
OsuTourney filter; draft/match flow without API; JSON export/import via native
Save As / Open dialogs (`plugin-dialog` + `plugin-fs`). Nothing is sent to
OsuTourney web/API.

## Dev

```bash
pnpm --filter @osutourney/referee tauri:dev
```

Env: `VITE_API_URL`, `VITE_WS_URL` (defaults to production hosts).

## Downloads (humans)

Marketing `/referee` links to the repo
[GitHub Releases](https://github.com/osutourney/osutourney/releases) page.
Referees pick the installer for their OS:

| OS | Asset | Install |
| --- | --- | --- |
| Windows (x64) | `osutourney-referee-<ver>-windows-x64-setup.exe` | NSIS wizard (optional Desktop + Start Menu shortcuts under **OsuTourney**) |
| macOS | `…-macos-universal.dmg` | Open DMG → drag app to Applications |
| Linux | `.deb` / `.rpm` / `.AppImage` | Distro package or AppImage + `.desktop` as needed |

CI publishes **Win x64 only** (no Win x86). The GitHub repo is **public**, so
Releases (and the updater `latest.json`) are reachable without tokens. No extra
download proxy. A release published without running the referee workflow has no
installers: they are on an earlier release.

## Multi-OS release builds

Tauri builds **native** artifacts. Build each OS on that OS (or a matching CI
runner). Cross-compiling the webview stack from Windows → Linux/macOS is not
supported.

| Host | Targets | Installers |
| --- | --- | --- |
| Windows 10/11 | `x86_64-pc-windows-msvc` | **NSIS** (`-setup.exe`) primary |
| Linux (Debian/Ubuntu, Fedora, Arch, …) | `x86_64-unknown-linux-gnu` (+ optional `aarch64`) | `.deb`, `.rpm`, AppImage |
| macOS | `universal-apple-darwin` (or arch-specific) | `.app` + `.dmg` (+ `.app.tar.gz` for updater) |

Platform overlays live next to `tauri.conf.json`:

- `tauri.windows.conf.json` → `nsis` (branded header/sidebar, ES/EN)
- `tauri.linux.conf.json` → `deb`, `rpm`, `appimage`
- `tauri.macos.conf.json` → `dmg`, `app`

### One-time Rust targets

```bash
# Windows host
rustup target add x86_64-pc-windows-msvc

# Linux host
rustup target add x86_64-unknown-linux-gnu

# macOS host (universal needs both)
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

Linux also needs the usual Tauri system deps
([prerequisites](https://v2.tauri.app/start/prerequisites/#linux)).

### Scripts (`@osutourney/referee`)

```bash
pnpm --filter @osutourney/referee tauri:build:win-x64
pnpm --filter @osutourney/referee tauri:build:linux
pnpm --filter @osutourney/referee tauri:build:macos
```

Artifacts land under `apps/referee/src-tauri/target/<triple>/release/bundle/`.

## Auto-updater

Stack: `tauri-plugin-updater` + `@tauri-apps/plugin-updater`, with
`bundle.createUpdaterArtifacts: true`.

- **Endpoint:** `https://github.com/osutourney/osutourney/releases/download/referee-latest/latest.json`
  (stable tag `referee-latest`, not GitHub’s repo-wide “latest” release).
- **Pubkey:** embedded in `apps/referee/src-tauri/tauri.conf.json` /
  `updater.pubkey`. Private key is **never** committed
  (`**/src-tauri/.updater-key.priv`, `*.priv`).
- **CI secrets:** `TAURI_SIGNING_PRIVATE_KEY` (key contents or path string) and
  optional `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Generate the keypair once** (from `apps/referee`):

  ```bash
  pnpm exec tauri signer generate -w src-tauri/.updater-key.priv -p
  ```

  That writes the private key file and prints the **public** key. Put the public
  key in `tauri.conf.json` → `plugins.updater.pubkey` (and `updater.pubkey`).
  Put the private key contents in GitHub Actions secret `TAURI_SIGNING_PRIVATE_KEY`
  (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if you set one).

  You do **not** sign by hand day to day: the release workflow builds with those
  secrets and Tauri emits `.sig` + `latest.json` automatically.

### Soft vs forced update UX

On boot the app:

1. Reads `GET /referee/desktop-policy` (`minSupportedVersion`, `latestVersion`).
2. Calls the Tauri updater `check()` against `latest.json`.

| Case | Behaviour |
| --- | --- |
| Update available, current ≥ min | Dialog: **Update now** / **Later**. Later dismisses until the next launch. |
| Current &lt; `minSupportedVersion` | Blocking overlay: only **Update now** (shell unusable). |
| Offline / no update | Continue; never block unless below min **and** policy says so. |

Ops sets the floor with env **`REFEREE_MIN_SUPPORTED_VERSION`** on the API
(empty = no hard gate). Bump it when an old build must stop working.

## GitHub Actions (manual)

Orchestrator: [`.github/workflows/referee-desktop-release.yml`](../../.github/workflows/referee-desktop-release.yml)
Native packaging: [`.github/workflows/_referee-package.yml`](../../.github/workflows/_referee-package.yml)
(one reusable call per OS).

1. Publish the release `vX.Y.Z` first ([release](release.md)).
2. Actions → **Referee desktop release** → Run workflow → **Use workflow from:**
   the tag `vX.Y.Z` (`force` to re-publish installers). Optional input must match
   `package.json`.
3. Gate: builds when the referee `package.json` version differs from the previous
   global `v*` tag (`scripts/changed-referee.sh`) and release `vX.Y.Z` has no
   installers yet, unless **force**. It fails if the tag `vX.Y.Z` points at another
   commit, or if **draft** is set and that release is already published.
4. **frontend** (once): turbo deps + Vite → artifact `osutourney-referee-ui`.
5. **package** matrix (Win x64, Linux, macOS) via `_referee-package.yml`: restores
   that `dist/`, skips `beforeBuildCommand`, builds/signs only native installers
   → `.sig` / macOS `.app.tar.gz` with stable names. Filtered `pnpm install` +
   Rust cache keyed by target.
6. Attaches the installers to GitHub Release **`vX.Y.Z`** (global monorepo tag;
   created if missing), writes `latest.json`,
   and refreshes the `referee-latest` release asset (skipped when draft).
   **Do not rotate** `TAURI_SIGNING_*` / `updater.pubkey` — installed clients verify
   updates with the embedded pubkey.

`GET /referee/releases` still mirrors GitHub for ops/updater tooling; the
marketing page no longer depends on that catalog.

PR CI builds the Vite bundle (`pnpm --filter @osutourney/referee build`) via
Turbo; it does **not** run Tauri native packaging — that is this manual
workflow only.

## Brand / theme

Inside an edition the shell applies the edition palette
(`tournament → edition` cascade). Light/dark/system from `ThemeMenu` still
toggles `.dark` on `documentElement`.

On Windows, WebView2 **Fluent overlay** scrollbars use the OS accent color and
ignore CSS. The window sets `scrollBarStyle: "default"` so classic scrollbars
receive themed `--scrollbar-*` rules instead.
