# 07 — Bancho & autoreferee

Canonical detail: [docs/operations/bancho.md](../operations/bancho.md),
[docs/operations/autoreferee-release.md](../operations/autoreferee-release.md),
[docs/operations/referee-desktop.md](../operations/referee-desktop.md),
[docs/architecture/irc-session-pool.md](../architecture/irc-session-pool.md),
and `packages/autoreferee/docs/`.

## Boundary

- `packages/autoreferee` is an **internal workspace package**: IRC client,
  multiplayer commands, and the `MatchReferee` FSM. No BanchoJS, Nest, Drizzle,
  Redis, or standings/bracket knowledge in the engine.
- `apps/bancho` is the host: Redis affinity/leases, DB persistence, osu! API
  fetch → `score.apply`, qualifier standings, and `mp_url` bookkeeping.
- `packages/features/bancho-bot` is **orchestration only** (affinity, failover,
  queues). The referee FSM must never move there.
- Sibling apps consume the package with `workspace:*`. Development and PRs
  happen in this monorepo; there is no separate public repository or sync target.

## IRC session and capacity

- One IRC session per `edition:<id>` account, owned by `IrcSessionBroker`
  (lease/refcount, connects 8 min before `scheduledAt`; idle close 3 min; both
  are internal, not UI settings). Never open a second socket for the same account.
- Credentials live in `editions.settings.irc` (AES-GCM via `@osutourney/domain-kit`);
  env creds are fallback only. Save triggers a one-shot `irc_account.test`.
- Edition-wide `irc.enabled` is deprecated; enable per lobby with
  `lobbies.settings.autorefereeEnabled`. Disabling enqueues `stop_auto_ref`
  (detach FSM, keep the MP) and sets draft mode back to `manual`.
  `playersCanEnableAutoreferee` gates captain/player self-enable.
- Concurrent `!mp make` calls on a shared session are serialized FIFO in
  `LiveBanchoIrcClient`. Failover reattaches the existing MP from snapshot —
  never `!mp make` on reclaim.
- Capacity is donation-aware: free guilds get **1** concurrent lobby; active
  donations use `BANCHO_MAX_CONCURRENT_LOBBIES` (default **4**).

## Referee surfaces (web vs app)

- **Matches overview** (`apps/web` edition Matches): dense **staff-day cards**
  (`MatchStaffCard`) with primary **Referee sheet** CTA and inline
  referee / streamer / commentator assignment. Round chips filter the day;
  no Phase rail.
- **Web referee sheet** (`RefereeMatchSheet` on lobby Sheet + bracket Rundown):
  one surface — collapsible Bancho setup, center **Next Action** (step timer +
  draft actions + Copy state / Undo), always-visible broadcast/results copy,
  colored mappool chips (cover as card background). Manual draft: referee marks
  the roll winner (no random roll UI), then first pick vs first ban/protect when
  `rollOutcome` is `winner_chooses` (forced outcomes auto-apply). Streamers are
  `!mp addref`, never `!mp invite`. Lobby names follow Spodai:
  `{Abbr}: ({Red}) vs ({Blue})`.
  Draft chat lines (`draftChatPrompt` / `matchLiveStateText`) match Spodai
  Template wording for protect / ban / pick / TB / win. Generators live in
  `@osutourney/contracts` (`formatBanchoLobbyName`, `mpSetupBlock`,
  `mpMapBlock`, `matchLiveStateText`, `refereeRulesFacts`,
  `timerSecondsForDraftStep`). Web is still **copy-first** for Bancho commands
  (no IRC from the browser); draft actions hit the API.
- **App Referee** (`apps/referee`): same mental model as the web sheet (Steps
  flow, Next Action, rules with round cascade, broadcast copy, WBD, draft
  start with sides/mappool/rules, realtime lobby invalidation), but primary
  controls **send Bancho commands** over the local IRC session
  (`DraftHelperBar` / `mappool-panel` / teams invite / streamer `!mp addref`).
  Match workspace is a static span + bento (broadcast → rules → lobby,
  then state/fixed-height IRC | sheet). Web lobby sheet mirrors that layout
  with **copy buttons** instead of IRC. Desktop chrome: undecorated Tauri
  window + brand mark titlebar controls; bundle icons from
  `apps/web/public/brand/icon-512.png` via `pnpm tauri icon`.   Inside an
  edition the shell remaps CSS tokens to the edition brand palette
  (`tournament → edition`, soft dashboard-style remap).   Seasonal atmosphere
  (snow/wash) only on the staff home entry — cleared inside editions/matches.
  **End match** sends `!mp close` over IRC (when an MP channel is bound) then
  `POST …/lobbies/:id/close?advance=true`. Manual draft:
  mark roll winner **before** Start, then choice (first pick / first ban) when
  needed; **Omitir turno** skips the active protect/ban/pick (`POST …/draft/skip`).
  Draft tab has a quick-select mappool (available maps only; protects stay
  pickable) + winner mark.
  Setup mappool keeps covers / copy map / mods. Bancho lobby create uses
  `formatBanchoLobbyName`. Not the FSM host. Downloads: GitHub Releases
  (global `v*` + `referee-latest`); Windows **NSIS** `-setup.exe` (shortcuts); macOS DMG;
  Linux deb/rpm/AppImage. Signed auto-updater via `referee-latest/latest.json`;
  soft Later vs hard gate on `REFEREE_MIN_SUPPORTED_VERSION` —
  see [referee-desktop.md](../operations/referee-desktop.md).
  **Local mode** (device-only, signed-in): UUID tournaments in `localStorage`,
  mixed into the staff home grid with All / Local / OsuTourney filter;
  in-process draft (shared MatchDraft domain in `@osutourney/contracts`), JSON
  export/import — never synced to API/web.

## Match chat (timeout / wrong pick)

- Captains may call `!timeout` **between maps** (drafting or ready gate, never
  mid-map). Quota is `timeoutsPerTeam` (default 1); duration is
  `timers.timeoutSec` (default 120). No opponent ack; staff can force via
  `timeout.grant`.
- Captains may `!undo` / `!repick` before the map starts to clear a wrong pick
  (and last ban/protect while drafting). Dashboard `draft/undo` also dispatches
  `draft.undo` when the lobby is in auto mode.

## Scores and generated helpers

- Score SoT is host `map_finished` → osu! API → `score.apply`; IRC alone is not
  SoT. Missing/DC = 0. Staff overrides are never re-multiplied.
- `@osutourney/contracts` owns mod/FM/ranking helpers. The autoreferee package
  keeps a **generated internal copy** at
  `src/score/from-contracts.ts` so it has no contracts dependency:
  `pnpm autoreferee:codegen-helpers` regenerates, `pnpm autoreferee:check-helpers`
  verifies, and CI blocks drift. Never hand-edit the generated file.

## Release gate

Versioning and the live-smoke gate live in
[autoreferee-release.md](../operations/autoreferee-release.md). Keep README,
CHANGELOG, and this topic in sync when the version or gate changes. The package
uses the repository license (attribution mandatory; commercial use by written
authorization).
