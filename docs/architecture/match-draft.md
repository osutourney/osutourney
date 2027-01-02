# Match draft / rundown

Competition **draft** is the in-match protect/ban/pick/play rundown (not team-sheet prep).

**Runtime engine:** `@osutourney/autoreferee` (`packages/autoreferee` — draft script + FSM). Host persists snapshots / scores.

**Config cascade:** lobby override → `rounds.settings` (incl. `draft`, format, qual, timers, `mappool_id`) → `editions.settings.match_rules` → classic preset.

**Mappool resolution for referee options:** `payload.mappool_id` → draft
`matches.result.draft.mappool_id` → the round linked from the match's
`bracket_node_id` → the lobby's `round_id` round → `lobby.settings.mappool_id`.
The bracket node wins over a stale lobby round so autoscripts always load the
pool configured for the node being played (`apps/bancho/src/build-match-options.ts`).

**Dashboard UI:** Edition **Structure** (`…/editions/[edition_id]/structure`) — edition-level match rules template, per-round match/draft overrides (incl. mappool bind, schedule, stats visibility), and edition lifecycle status. Summary hub is analytics-only.

**Qualifier / FM:** lib runs lobby + validates freemod + emits adjusted scores; host saves them and writes the standings of the lobby. Who advances is decided by the whole round (see [bancho.md](../operations/bancho.md#qualifier--bracket)). Shared helpers: `@osutourney/rules` `applyModMultipliers` / `validateFmRules` (generated as an internal copy in `packages/autoreferee/src/score/from-contracts.ts` via `pnpm autoreferee:codegen-helpers`).

Persisted snapshot: `matches.result.draft` + `matches.result.autoref` (FSM snapshot) for dashboard / failover; live FSM is `@osutourney/autoreferee`.

**Draft order:** `protectOrder` / `banOrder` (`abab` by default, `abba`, `winner_first`, `loser_first`, `fixed`) resolve match draft → round → edition and drive the autoreferee's script. An explicit `0` in `timeoutsPerTeam`, `maxAbortsPerMap`, `mp.extraSlots` or the grace timers means "none", not "default".

**Second ban phase** (`draft.secondBan` = `{ afterPicks, bansPerTeam, first }`, edition or round; `null` on a round drops the edition's): after `afterPicks` maps are picked and played, `first` starts a ban phase, sides alternate, and picks then go on in the same alternation. `first` is `last_map_winner` | `last_map_loser` | `roll_winner` | `roll_loser` | `same` | `reverse` (the last two relative to who opened the first ban phase). With `last_map_*` the side stays open until the result is recorded, follows corrections and undo until the first of those bans, and is chosen by the referee (autoreferee: whoever bans first) when no winner is known. Skipped when no pick would follow.

**Score and corrections:** each done `play`/`tiebreaker` phase keeps its winner in `side`, and the score is derived from them (`draftScore`); a score typed by staff is stored as `scoreAdjust` on top. Drafts saved without winners keep their stored points, capped at the number of played maps without a winner. A done protect, ban or pick can change its map, and a played pick its winner, without undoing later steps (`applyDraftEdit`, `POST …/draft/edit`; same limits as the live draft). The autoreferee takes map corrections but keeps its own score (use `!score`).

**Special rules** (edition or round; the autoreferee enforces them, a draft run by hand only shows them):

- `draft.tierBan` = `{ tier, perTeam }`: a `player_ban` phase before the map bans, in ban order. Each team names a map that rival players of that tier cannot play; that map can no longer be banned. A round stores `null` to drop the one of the edition.
- `draft.blindProtects`: captains send their protects to the bot by private message and they are announced together.
- `rollOutcome: higher_seed_chooses`: no roll, the better seed chooses. Without both seeds the bot asks for `!roll`.
- Lineup: `rosterRules.tiers[].perMap` is checked before each map starts, tiebreaker included.
- Free Mod: `fmRules.minMods` is the total of mods of a team (a player with mods counts 1), and `fmRules.modWeights` (`{ "EZHD": 2 }`) changes what a combination counts.
- Multipliers: a key can be a combination (`EZHD`), which replaces the ones of its mods. `beatmaps.metadata.modMultipliers` goes over the ones of the match on that map. The bot mirrors them in the lobby (`match_rules.mapMultipliers`), so an import of scores uses them only if the bot prepared the lobby.

**Warmups:** on/off per edition or round (`warmups` in match rules, default on; off skips the vote and goes straight to the roll). When on, one host at a time (red → blue). **Rolls:** tie → silent internal re-roll (no announce until unequal).

## Shape

- `mode`: `manual` \| `auto`
- `rules`: bans/protects per team, `firstPick` (`roll`\|`red`\|`blue`), `bestOf` / `firstTo`
- `phases`: ordered draft-script steps `{ type, side?, slot?, beatmap_id?, status }` (unrelated to the removed Phase entity)
- `roll`, `protects[]`, `bans[]`, `picks[]`, `score`, `mpIds[]`, `status`

## API (`/dashboard/competition`)

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `lobbies/:id/draft` | Snapshot |
| `POST` | `lobbies/:id/draft/start` | Attach rules/mappool; auto red/blue from match home/away (else `draft_team_mode=false`); optional `rules.playersPerSide` / `rules.lineupMode`; `auto` available on every guild within the fixed operational lobby cap + Bancho `start_auto_ref` on the edition IRC session |
| `POST` | `…/draft/roll` | First-pick rolls |
| `POST` | `…/draft/protect` \| `ban` \| `pick` | Map actions (+ `referee_dispatch` when auto) |
| `POST` | `…/draft/play` | Record map winner |
| `POST` | `…/draft/edit` | Correct a done entry (map and/or winner); also `bracket-nodes/:id/series-draft/edit` (map only) |
| `POST` | `…/draft/undo` | Undo last action (also dispatches `draft.undo` to Bancho when lobby is auto) |
| `POST` | `…/draft/skip` | Manual omit of the active protect/ban/pick (timer with no reply); marks the step `skipped` |
| `PATCH` | `…/draft/score` | Patch team totals |
| `PATCH` | `…/draft/sides` | Referee swap `red_team_id` / `blue_team_id` |
| `POST` | `…/bancho-invite` | Queue invite; returns `event_id` |
| `POST` | `…/bancho-addref` | `!mp addref` |
| `POST` | `…/bancho-failover` | Reclaim sticky worker → dispatch (reattach MP) |
| `GET` | `lobbies/:id/standings` | Qual standings |
| `GET` | `lobbies/:id/autoref` | Snapshot / `enabled` / replay queue |
| `PATCH` | `lobbies/:id/autoref` | Toggle `autorefereeEnabled` (+ optional `start_auto_ref`) |
| `POST` | `rounds/:id/finalize-qualifier` | Close (or reopen with `closed: false`) a qualifier round and seed the bracket |
| `POST` | `lobbies/:id/referee_dispatch` | Live dispatch |
| `PATCH` | `player-scores/:matchScoreId/:playerId` | Staff override |

Each step writes AuditLog (room `lobby:{id}` / `match:{id}`) → Redis `ot:realtime` → `apps/ws`.

## Control

Same rundown can be advanced by:

- **IRC chat** inside `@osutourney/autoreferee` (`!roll`, `!ban`, `!pick`, …)
- **Dashboard** → DB draft + `referee_dispatch` to the live `MatchReferee` when `mode=auto`

Manual mode updates DB only (no IRC). Slot tokens resolve against the draft `mappool_id`.

## Modes

- **Manual:** referee drives steps via API; Bancho optional for invite/addref.
- **Auto:** host starts `MatchReferee` on the edition's shared IRC session (creates MP); sticky worker owns the live match; DB snapshot updated from events. Concurrency is a fixed operational cap, not a plan gate.

See `docs/operations/bancho.md`.

Package: `packages/features/competition` (`domain/match-draft`, `application/match-draft`).

## Players per side (lobby cupo)

- Edition **General → team size** (`editions.team_size`) is the source of truth for how many players per side play each map.
- Bancho / Autoreferee resolve cupo as: draft/lobby override → round `settings.playersPerSide` → `match_rules.playersPerSide` (kept in sync when General or Rules save) → **`edition.teamSize`** → `1`.
- Match rules UI no longer edits `playersPerSide`; round settings may override (empty = inherit team size).

## Best of / series length (display + cascade)

- Effective Bo comes from `matches.best_of` (if set) → active draft rules → **round** `settings.draft` → edition `match_rules.draft` (`resolveBestOf` / `formatBestOfForRound` in `@osutourney/contracts`).
- Each round can **Inherit** edition rules or **Customize** Bo, bans, protects, orders, same-mod streaks, soft timers, mp, broadcast (`ROUND_RULE_KEYS`). Different rounds may use different Bo.
- Surfaces that show the effective Bo: bracket cards, round list/detail, match staff cards, public match/schedule/rounds, referee list.

## Roll choice, locks and same-mod streaks

- After the roll the winner chooses (`POST …/draft/choice`): `first_pick`, `second_pick`, `first_protect_ban` or `second_protect_ban`; the loser takes the rest. Without a choice the winner leads every phase. Tied rolls only increment `rollTies`.
- Manual referee UI (web + app): mark the roll winner, then when `rollOutcome` is `winner_chooses` show **first pick** vs **first ban/protect** (sheet-style). Forced outcomes auto-apply `choice` after roll. Map actions stay gated until a choice is set when the winner must choose. Skip turn / undo stay available.
- `rules.rollOutcome` can skip that prompt: `winner_chooses` (default), `winner_first_pick`, `winner_first_ban`, `winner_first_protect_ban` (when protects are enabled), or `higher_seed_chooses` (the better seed chooses, without a roll). Legacy free-text `rollRules` is ignored.
- Autoreferee adapts when bans/protects are zero: no draft phases → auto first pick; bans only → first ban vs first pick; protects → first protect+ban vs first pick.
- Settings UI (`RollOutcomeField`) sits next to bans/protects and **filters** outcomes the same way; labels for `winner_chooses` switch between bans-only and protects contexts. See `apps/web/src/lib/rule-extras.ts` (`rollOutcomesForDraft`).
- `rules.protectOrder` / `rules.banOrder`: `abba`, `abab`, `winner_first`, `loser_first`, `fixed`. Defaults are **abab** (sheet-style). `expandSideOrder` mirrors the second half for `abba` (documented deviation from a plain alternation).
- `rules.doublePick` / `rules.doubleBan`: when true, the same map may be picked/banned by both teams. Exposed in rule extras. `rules.maxSameModPickStreak` / `rules.maxSameModBanStreak` cap consecutive same-mod picks/bans (empty/0 = unlimited).
- Selectable maps for UI use `usedBeatmapIdsForDraftStep` (protects stay pickable; doubles respected) — same rules as domain `assertMapAllowed`.
- `draft.locks` = `{ unbannable, unprotectable, tiebreaker }`, loaded server-side from the pool (`beatmaps.unbannable` / `unprotectable`, migration `0016`; the tiebreaker slot is always locked). The web `DraftBoard` disables locked maps via the slot `Select`.

**Dashboard referee UI (sync):** `RefereeMatchSheet` uses a stepped flow (Setup → Draft → Scores → Finish). Draft actions use a single **slot selector** plus one mappool list showing status (no duplicate pick grids). Pick winners are marked inline on the rundown (`POST …/draft/play`). Qualifier / `play_all` formats skip the Draft step.
- In a room with the Autoreferee, only the captain whose turn it is can protect, ban or pick. A tied map is played again.
- The tiebreaker is only played when both teams reach `firstTo - 1`; otherwise its step is skipped.

Group matches are ordinary bracket nodes (`state.side = 'group'`, `state.matchday`) without a next node: same draft, Bo and mappool rules, taken from the Groups round.

## Sync and async series

- **Sync:** one lobby, one draft in `matches.result.draft` (routes above).
- **Async:** one shared **series draft** per bracket node in `bracket_nodes.state.series_draft = { draft, results[], finalizedAt? }`, built by the referee in the rundown; the two lobbies keep their own schedules. Lobby side mapping: `playing_side` `home|blue` → red (home), `away|red` → blue (away).
- Routes under `/dashboard/competition/bracket-nodes/:id/series-draft` (`GET`; `POST` `start`, `roll`, `choice`, `protect`, `ban`, `pick`, `tiebreaker`, `undo`, `import-scores`, `confirm`, `finalize`). Capabilities: `ReadDashboard` to read, `ModifyBracketNodes` to mutate. Every mutation writes AuditLog + DomainEvent.
- `import-scores` reads both lobbies' scores and **suggests** a winner per map; the referee **confirms** (`confirm`). The series closes at the first side to `firstTo`; later maps are informative and carry `details.countsForMatch=false`.
- `finalize` writes both lobby matches (winner, `result.home_score/away_score/series`), upserts `match_scores` (`won`, `details.countsForMatch`) and `team_scores`, then `advanceBracketNode`.
- **Stats rule:** every map score counts for statistics (`countsForMatch=false` included); only forfeited matches are excluded (`packages/features/stats` `isStatsRow`, `draftStats`).

## Match metadata, readiness and timers

- `matches.result` also stores `streamUrl`, `vodUrl`, `eventLabel`, `hidden` (`PATCH /dashboard/competition/matches/:id/meta`, `readMatchMeta` / `mergeMatchMeta` in `@osutourney/contracts`). Hidden matches are filtered out of the public site API.
- `matchReadiness` produces notices (missing teams/schedule/referee/MP link/VOD, countdown, overdue, ongoing, finished, plus `lineup_locked`, `late_ban`, `forfeit_due`).
- Deadline timers (`lineupLockSec`, `lateBanSec`, `autoForfeitSec`) live in `timers` of `editions.settings.match_rules` and `rounds.settings` (round wins). They are **advisory notices only**: nothing auto-forfeits, because the absent side cannot be determined automatically.
- Round/edition extras editor: `apps/web/src/lib/rule-extras.ts` + `MatchRuleExtras` / `RollOutcomeField` (`rollOutcome` next to bans/protects; same-mod streak limits nested under `draft`, orders, timers in minutes, `mp` team mode / win condition / extra slots). Round keys `timers`, `mp`, `rollOutcome`, and `draft` (streaks live inside `draft`) are part of `ROUND_RULE_KEYS`.

## Referee helpers and exports

- `@osutourney/rules` `referee-helpers`: `!mp` command blocks (`mpSetupBlock`, `mpMapBlock`, `mpForfeitBlock`), `streamTitle`, `announcementText`, `resultsCopypasta`, `scheduleText` (Discord-ready schedule). Stream / Discord titles include team `#seed` when set; Bancho lobby names stay unseeded. Paste templates (`broadcast.streamTitle` / `announcement` / `startingSoon`) resolve edition `match_rules` → round `settings` → lobby `settings` → match `result.broadcast` (later wins per field); edit under Settings → Rules, round custom rules, or match meta.
- Round keys include `broadcast` in `ROUND_RULE_KEYS` (inherit = key absent).
- **Dashboard referee sheet:** lobby **Sheet** and bracket **Rundown** both mount `RefereeMatchSheet` (Next Action + collapsible setup + colored mappool + draft API actions + WBD via `POST lobbies/:id/forfeit`). Async series still uses `NodeRefereeKit` for one-clicks. Setup-tab WBD uses `POST bracket-nodes/:id/forfeit` (advances the bracket). Matches overview uses `MatchStaffCard` (Referee sheet CTA + inline staff); Discord schedule export stays on the list.
- Edition **Settings → Rules** is a single Spodai-ordered Match rules card (Series → Draft → Soft notices → Lobby), with “More options”, Free Mod and Autoreferee timers below.
- `GET /dashboard/stats/editions/:id/draft-stats`: pick/ban/protect counts and rates per slot, overall and per round (async series counted once per node; forfeits skipped). Dashboard **Stats → Pool stats** shows Spodai-style per-slot protect/ban/pick rate bars grouped by mod family (NM/HD/…), plus the edition’s score/leaderboard tabs which go beyond a classic sheet.
