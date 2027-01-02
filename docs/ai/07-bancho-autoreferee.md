# 07 — Bancho, autoreferee & referee surfaces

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
  (detach FSM, keep the MP) and sets draft mode back to `manual`; enabling again
  returns to the same room, or opens one only if Bancho already closed it.
  `playersCanEnableAutoreferee` gates captain/player self-enable.
- Concurrent `!mp make` calls on a shared session are serialized FIFO in
  `LiveBanchoIrcClient`. Failover reattaches the existing MP from snapshot —
  never `!mp make` on reclaim.
- Capacity follows the edition's license: **2** concurrent lobbies when free, **4** when licensed
  (`BillingService.lobbyLimit`), never above `BANCHO_MAX_CONCURRENT_LOBBIES`.

## Referee surfaces (web sheet vs desktop app)

Both share one mental model: a **`Steps` flow** Setup → Draft → Scores → Finish
(Draft omitted for qualifier / `play_all`), one **draft view** (`DraftView` of `@osutourney/ui`: what
is asked for now in the team's color, the mappool cards to choose from, and one editable log), one
place for the countdown to choose and the map start (`MatchClock`), a rules strip with the round →
edition cascade, and always-visible broadcast copy. Finishing closes the lobby
and advances the bracket. The web **copies** Bancho commands; the desktop app
**sends** them over its local IRC session. Neither hosts the FSM. `!mp set` uses the team mode and win
condition of the rules (`teamModeCode` / `scoreModeCode` of `refereeRulesFacts`). The desktop app joins
the channels of its open matches again after reconnecting.

When the Autoreferee ends a match (or a forfeit) the host records the winner and advances the
bracket by itself ([03 — Domain](./03-domain.md#match-results)).

**Shared rules**

- Manual draft: the referee marks the roll winner (no random-roll UI), then
  first pick vs first ban/protect when `rollOutcome` is `winner_chooses`
  (forced outcomes auto-apply).
- Match notices (results, player reminder, stream started): the referee copies them or has the bot post
  them, from the web sheet and the desktop app
  ([Discord messages](05-operations.md#discord-messages)). A local edition of the desktop app has no bot:
  it only copies the results message, with a format kept on the device.
- Streamers get `!mp addref`, never `!mp invite`. With the room open, assigning a streamer adds
  them, the Autoreferee adds the lobby's streamers with the rest, and a streamer asks again with
  "Request addref" (`POST …/lobbies/:id/streamer-addref`). A replaced streamer is not removed
  from the room.
- A lobby takes any number of referees, streamers and casters: the first of each is the main one
  and the rest are substitutes. With the Autoreferee on, the dashboard shows it as the referee.
- Lobby names / chat lines follow Spodai wording (`{Abbr}: ({Red}) vs ({Blue})`,
  protect/ban/pick/TB/win prompts). Generators live in `@osutourney/contracts`:
  `formatBanchoLobbyName`, `mpSetupBlock`, `mpMapBlock`, `draftChatPrompt`,
  `matchLiveStateText`, `refereeRulesFacts`, `timerSecondsForDraftStep`.
- Every draft step, in the referee panels and in the bot, is one state line: score, then who
  acts and what they do (`Red | 1 - 0 | Blue // Bo9, Blue your first ban please`).
- Broadcast / Discord copy titles include `#seed`; templates are editable
  edition → round → match.
- Free Mod shows as colored `SlotChip`s; mappool chips use the cover as background.

**Web (`apps/web`)**

- Edition **Matches**: dense `MatchStaffCard`s (**Open** CTA + inline
  referee/streamer/commentator with clickable `OsuUserChip`s; effective Best of
  via `MatchMetaChips`). Filter with `ListFilters` (no round chips, no Discord
  schedule textarea, no Phase rail). Qualifier rounds appear only under
  Qualifiers as lobbies. Bracket nodes and round cards also show Bo; per-round
  overrides (Bo / bans / protects / timers) live in Rounds → [round] → Customize.
- **Lobby detail** is a single view (no tabs): span + bento — broadcast → rules
  (`RefereeRulesStrip`) → Bancho **copy** strip; state on the left,
  `RefereeMatchSheet` on the right; no IRC column; match reminder only in the
  broadcast strip. Ops strip: staff claim/assign + autoreferee + Bancho invite
  (Qualifiers: **add team** instead of addref).
- Setup lists teams + members (H2H Red/Blue, or qualifier `settings.team_ids`
  with add/remove). Draft uses `DraftBoard` (map cards that copy commands and choose maps; winners
  from `match-scores`, confirmed in the "now" banner). Scores
  holds MP import / manual entry.
- Async **series** nodes reuse the Steps labels over schedules → shared draft →
  per-map results → finalize.
- Public match detail: `PublicMatchRundown` with per-pick winners when
  `match-scores` exist. Draft actions always go through the API.

**Desktop (`apps/referee`)**

- `MatchWorkspace`: match bar on top, then the sticky `Steps` (Setup → Draft →
  Scores → Finish) beside a fixed-height IRC panel (below them in one column).
  The step follows the match until the referee picks one. Setup holds lobby
  controls, teams, rules and broadcast copy; Scores imports from the MP link
  (`…/import-osu-scores`; hidden for offline matches, which have no manual entry
  there either); Finish holds win by default, End match and broadcast copy. Controls send IRC (`MatchClock`, `mappool-panel`,
  team invites, streamer `!mp addref`); lobby create uses `formatBanchoLobbyName`.
- Roll winner is marked **before** Start; **Omitir turno** skips the active
  protect/ban/pick (`POST …/draft/skip`). The mappool cards choose the map of the active step and
  keep load / copy map / mods; the app shows the time left of the countdowns it started itself.
- **End match** (Finish step) sends `!mp close` (when an MP channel is bound) then
  `POST …/lobbies/:id/close?advance=true`. Realtime invalidates the lobby.
- Chrome: undecorated Tauri window with brand titlebar; icons from
  `apps/web/public/brand/icon-512.png` via `pnpm tauri icon`. Inside an edition
  tokens remap to the edition palette; seasonal atmosphere only on the staff home.
- **Local mode** (device-only, signed-in): UUID tournaments in `localStorage`,
  mixed into the home grid (All / Local / OsuTourney filter), in-process draft
  (shared MatchDraft domain in contracts), JSON export/import — never synced.
- Distribution: GitHub Releases (global `v*` + `referee-latest`), Windows NSIS,
  macOS DMG, Linux deb/rpm/AppImage; signed updater with soft "Later" vs hard
  gate on `REFEREE_MIN_SUPPORTED_VERSION` —
  [referee-desktop.md](../operations/referee-desktop.md).

## Match chat (timeout / wrong pick)

- Captains may call `!timeout` **between maps** (drafting or ready gate, never
  mid-map). Quota is `timeoutsPerTeam` (default 1); duration is
  `timers.timeoutSec` (default 120). No opponent ack; staff can force via
  `timeout.grant`. No map starts during a timeout unless staff force it.
- Only captains roll (0–100) and answer the optional tiebreaker; only players end warmups.
- A referee that takes over a running map waits for it to finish; if it had already ended, the host
  reads it from the osu! API. Counted games are kept in `settings.autoref_counted_games`.
- Captains may `!undo` / `!repick` before the map starts to clear a wrong pick
  (and last ban/protect while drafting). Dashboard `draft/undo` also dispatches
  `draft.undo` when the lobby is in auto mode. Correcting a done map there dispatches `draft.edit`;
  bans of a second ban phase can be undone until a map is picked after them.

## Panic and hand-over

- Referees of the lobby (its assigned ones first, then edition staff with `ModifyScores`) get
  `!mp addref` when the room opens, so they can run it at any moment.
- `!panic` in the room (players of the match and those referees), or **Stop the bot** in the
  lobby dashboard: the bot stops its timers, stays in the room and does nothing. The host marks
  `settings.autoref_panic`, audits it and sends a Discord DM to the referees.
- Staff only: `!score <red> <blue>` for maps played by hand, `!bot` (or **Give it back**) to
  continue. A map that ended while stopped is applied then. A restart keeps it stopped.
- Turning the autoreferee off and on returns to the same room with the score of the match draft.

## Special draft rules

- `draft.tierBan`, `draft.blindProtects`, `rollOutcome: higher_seed_chooses` and the
  tier limits per map (`rosterRules.tiers[].perMap`) are enforced only by the
  autoreferee. In a draft run by hand the rules strip shows them and the referee applies
  them: do not write that the app does.
- The start of a map is blocked while the lineup breaks a tier limit or includes a banned
  player; the bot says what is missing. Staff can still start it.

## Scores and generated helpers

- Score SoT is host `map_finished` → osu! API → `score.apply`; IRC alone is not
  SoT. Missing/DC = 0. Staff overrides are never re-multiplied.
- `@osutourney/rules` owns mod/FM/ranking helpers (FM schemas in `@osutourney/contracts`). The autoreferee package
  keeps a **generated internal copy** at
  `src/score/from-contracts.ts` so it has no contracts dependency:
  `pnpm autoreferee:codegen-helpers` regenerates, `pnpm autoreferee:check-helpers`
  verifies, and CI blocks drift. Never hand-edit the generated file.
- Multiplied scores are rounded **down** (the streaming client does the same).
- Each map keeps the accuracy, combo and hit counts of every player, and the `startedAt` /
  `finishedAt` osu! gives the game (audit). Draft actions keep their time (`at`).
- `GET dashboard/editions/:editionId/export/divisions/:divisionId/streaming` writes the fixed
  data of a division (teams, players, stages, public pools) the streaming client runs matches on.
- `GET dashboard/editions/:editionId/export/matches/:matchId/streaming` writes the file the
  streaming client imports (`contracts/streaming-export.ts`, built in `features/stats`).

## Release gate

Versioning and the live-smoke gate live in
[autoreferee-release.md](../operations/autoreferee-release.md). Keep README,
CHANGELOG, and this topic in sync when the version or gate changes. The package
uses the repository license (attribution mandatory; commercial use by written
authorization).
