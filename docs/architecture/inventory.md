# Domain inventory (OsuTourney v1)

Status legend: `Done` (implemented and hardened) | `Partial` (usable slice, thinner than intended) |
`Pending` (not implemented).

| Area | Package / app | Status |
|------|---------------|--------|
| health | apps/api | Done |
| auth + user + osu + api-key | features/identity | Done — HTTP `GET/POST/DELETE /auth/api-keys` (+ `POST /auth/api-keys/:id/regenerate`) for user keys; `PATCH /auth/me/preferences` for theme and time zone |
| tournament | features/tournament | Done — CRUD + guild list; cover/banner/icon upload+clear and theme settings patch; public `/site/tournament-cards`, `/site/tournaments/search`, divisions/free-agents |
| site view bundles | api + contracts | Done — `GET /site/editions/:id/site-bundle`, `…/competition/editions/:id/brackets-bundle`, `…/stats/editions/:id/stats-bundle`; mappools `?includeBeatmaps=1` |
| division | features/tournament | Done — normalize, ensure-default, reorder, ownership assert; Nest extras (code/capacity/parent/eligibility/rules) folded into settings + Nest-shaped present |
| edition (+ portal, structure, theme, content, discord setup, visibility, lifecycle, media) | features/edition + media | Done — public site rendered from bbxlang sheets (shared templates in `site_templates`, edited in `/ops/site-templates`; staff sheets in `site_pages`, highlighting editor with formatter, diagnostics and device-width preview), `/bbx` data context (`docs/architecture/bbx-context.md`), client tokens `otc_` (`/ops/client-tokens`), theme patch, structure recompute, Discord setup apply (persists created role/channel ids), draft visibility, lifecycle refresh; edition listings carry `brand` (assets + `color`, hex from `settings.colors.primary|accent`, frozen in the completion snapshot) and `staff` + `staff_count` (all active staff ranked host → co-host → … by `rankStaffForCard` in contracts, also used by the public directory) for the cards; roster hooks assign Discord roles on staff approve, player register, and team create |
| team membership → absorbed into assignments | features/roster | Done |
| eligibility-policy | features/edition/eligibility | Done — CRUD + evaluateRules + evaluate-by-player; fit recommendations only, host override requires reason + audit |
| published-composition-template | features/edition/composition | Removed from HTTP — DB table kept; portal uses typed blocks instead |
| player | features/roster | Done — register/get/patch with country/timezone/rank/badge/isReserve; assign with reserve flag; withoutTeam list filter; Go SoT field set (Nest denorm edition/tournament labels stay joined at read edges); repair/transfer helpers |
| tiers, BWS and ratings | contracts `roster-rules` + features/roster | Done — `POST /dashboard/editions/:id/players/refresh-stats` (worker `roster.refresh-stats`, one player per second) and `…/players/ratings` (CSV rows by osu! id or name); composition limits on every way into a team. The o!TR API is not connected |
| captain draft | contracts `team-draft` + features/roster `TeamDraftService` | Done — staff `dashboard/editions/:id/drafts` (CRUD, `/pick`, `/{shuffle,start,pause,resume,undo,finish}`), captains `POST user/editions/:id/drafts/:draftId/pick`, public read `site/editions/:id/drafts`; turns end in the worker (`roster.draft-turn`: a delayed job per turn and a sweep every 15 s) |
| team | features/roster | Done — create/get/update with source/seed/averageRank/countries/editorPlayerIds + icon→logoUrl alias; Nest denorm edition/tournament labels stay joined at read edges; `balance-free-agents` |
| staff-member (+ permissions) | features/roster | Done — role matrix, accepted-staff lookup, and country/region/division/guild scopes ported; entity-id-only mutations require callers to supply `edition_id` for the API guard |
| team-invite | features/roster | Done — captain invites and player join requests, answered by the other side (`POST /user/editions/:id/invites`, `POST /user/team-invites/:id/{accept,reject,cancel}`), Discord DM, roster cap |
| screening (full) | features/roster | Done — announce-template + announce-results (Discord channel) |
| round | features/competition | Done — auto-schedule + qualifier lobby grid (no plan gates) |
| bracket + bracket-node | features/competition | Done — advance + forfeit-by-side + close-and-advance with dual-lobby / Nest async home-away gates |
| lobby (+ referee/streamer/caster, forfeit, import, draft) | features/competition + bancho-bot | Done — staff join/leave/clear + Nest path aliases, schedule, lock/unlock, forfeit-by-side, client-mapped import-scores (`events`/`osuMatchId` + live fetch via client_credentials when `OSU_CLIENT_*` set; otherwise link-only), match draft/rundown API, bancho-invite → `bancho.commands` queue (osu id); automatic draft available to all guilds; availability auto-schedule |
| match + match-score + team-score + player-score | features/competition | Done — list/get/update/schedule + score upserts; `GET …/matches/:id/corrections` window |
| referee | features/competition | Done — create/update/publish + Nest `/referee(s)` `/streamer(s)` `/caster(s)` join/leave aliases; public `GET /referee/releases` catalog + `GET /referee/desktop-policy` (minSupported); marketing `/referee` → GitHub Releases |
| mappool + beatmap + generate-pack | features/mappool | Done — each beatmap credits its pooler (`beatmaps.pooler_id`, mappooler staff); the pool lists the distinct poolers |
| pool suggestions, threads and votes | features/mappool + features/community | Done — suggestions with votes and selection into the pool; threads per map for pool staff; `community` knows no subject, each brings its access rule |
| pool replays | features/mappool | Done — `.osr` header parsed, map checked against the osu! checksum, stats and download for pool staff |
| public feedback and edition survey | features/community + worker | Done — tournament wall, mappool and edition reviews with stars, tournament average of its editions, one Discord DM per participant when an edition ends |
| follows and match reminders | features/community + worker + discord-bot | Done — follow teams, players and matches; DMs for dates, reminders, results and cancellations |
| staff events | features/community + worker + discord-bot | Done — dashboard page, public home and schedule, reminders, Discord scheduled events |
| player profiles and performance points | features/ratings + worker | Done — Elo from match history with tournament weight and results that fade with age; global leaderboard and profile |
| team-sheet | features/product | Done — field parity + meta rounds/beatmaps + lineup generate + mappool-linked ensure/sync (published pools of active rounds only); sheets with no edition add their own rounds and maps |
| team-workspace | features/product | Done — join-link CRUD, invite by user_id/discord_id with optional Discord DM notify, open-token accept, round/beatmap/sheet surfaces, realtime events |
| user-availability | features/product | Done — weekly + overrides + user/team calendar resolve; JwtAuthGuard `/users/me` routes bind user_id from auth |
| schedule-request | features/product | Done |
| licenses | features/billing | Done — two free editions a year per tournament; one-time edition credit packs via Paddle |
| notification | features/notify | Done — enqueue → job → mark sent/failed; Nest-aligned channel/DM templates; `dm:` / `channel:` / webhook targets with DM open+send delivery |
| stats | features/stats | Done — CSV/JSON edition export (players/teams/stats/team seeds) for every guild. The seeds export (`export-seeds.ts`, `loadSeedBreakdown` in competition) has the score and seed of each team per map, and of each player in JSON, for reveal shows made outside |
| catalogs + search | features/catalogs | Done — by-ids/search + divisions/users/schedule-requests; players search/by-ids join users (username/osuId) |
| realtime | apps/ws | Done |
| discord (+ slash, bot-commands, guild) | features/discord-bot | Done — catalog slash handlers + option-bearing Discord registration payloads (`GET /bot-commands/registration`); lobby mutate parity; guild UX (`POST /discord/guilds/search`, categories, members search, `GET /discord/bot/invite`+callback); Bancho IRC via `apps/bancho` |
| discord setup, member roles, staff shifts | features/edition + discord-bot + community + worker | Done — required and optional roles/channels, custom ones, channel permissions applied on Discord; roles follow registration, screening, team, captaincy and staff; staff are asked about new times and released places are offered ([discord.md](../operations/discord.md)) |
| bancho IRC / auto-ref | apps/bancho + features/bancho-bot | Done — gateway+workers, dispatch, stable worker id, releaseLobby, slot→beatmap, ready gate, player_scores, CI image `osutourney-bancho` |
| staging-access | features/staging-access | Done — status/me, allow/deny/list, exempt-path gate; discord_id→user_id resolve on allow/deny |
| contributor | features/contributor | Done |
| audit / domain_event / job_run | features/audit + jobs | Done |
| operations admin | features/operations | Done — overview, directory search, tournaments list, license directory, purchase records |
| media assets | features/media | Done — sharp WebP optimize; per-role tournament font upload (woff2/woff/ttf/otf, 2 MB); stack `cdn` nginx + host bind; single-server Cloudflare cache; theme-pack HTTP removed |

Won’t port: Mongo one-shot `migrate-mongo` only.

## Gap close log

- Auth: osu! sign-in, authenticated Discord linking (required to register or organize), signed OAuth state,
  access/refresh JWT cookies, refresh/logout, and bearer-token support.
- Staff authorization: capability matrix plus country, region, division, and guild
  scopes on protected roster and competition actions.
- Realtime: domain-event publication through Redis to the separate Socket.io process.
- Media and mappools: asset uploads and queued mappool pack generation.
- Scheduling: supported request kinds now apply their lobby/match scheduling effects on approval.
- Screening: create/revert/finalize plus player appeals with evidence files (tournament
  site only) and a staff review thread; accepting an appeal approves the player; see
  [screening appeals](screening-appeals.md).
- Stats and operations: match-win leaderboards, registration and visibility-aware
  mappool counts, recent H2H match ids, JWT-backed ops membership, and `/ops/me`.
- Billing: edition licenses per tournament; Paddle one-time checkouts grant credits.
- Competition: lobby schedule/unlock, staff join-leave with `*_ids` arrays, forfeit by
  side (lobby + bracket node), close-and-advance with dual-lobby + Nest async home/away
  gates, client-mapped `import-scores`, match draft/rundown (manual + auto),
  bancho-invite → queue (osu id), Nest referee/streamer/caster join/leave aliases,
  match get/list/update/schedule, team/match score lists, and referee-release publish.
- Bancho: `BANCHO_ROLE=gateway|worker|all`; `@osutourney/autoreferee` (no BanchoJS); Redis affinity + soft capacity.
- Discord: catalog slash handlers + `GET /bot-commands/registration` Discord API payloads
  with typed options; lobby mutate parity (schedule/lock/referee/set-osu-lobby/import);
  notify delivery helpers hardened; ops `/ops/payments` lists billing actions
  (no separate payments API).
- Ops/notify/roster R4: `/ops/directory`, `/ops/tournaments`, `/ops/licenses`;
  Nest-aligned notify templates with `dm:`/`channel:`/webhook delivery; player
  country/timezone/isReserve + team source/countries/averageRank/editors + icon→logoUrl.
- Tournament/division/edition/staging: division normalize + ensure-default;
  Nest division extras (code/capacity/parent/eligibility/rules) + present shape;
  edition draft visibility + lifecycle refresh planner (worker + on-demand);
  staging allow/deny/list + APP_GUARD with Nest-style exempt paths.
- Product: team-sheet field parity (votes/marks/comments/comforts/lineups + meta
  rounds/beatmaps), workspace join-link/sheet/round-beatmap deepenings, Discord-id
  invite + DM notify, open-token accept, and JwtAuthGuard `/users/me` availability.
- Edition/eligibility: BBCode site pages + theme patch, apply-to-player
  recommendations/flags; no demotion.
- Catalogs/media R2/R5: players catalog join search, BlobStore local + Blobgate drivers.
- Manager parity gaps: auto-schedule + qualifier lobby grid; CSV/JSON
  edition exports; match corrections window; screening Discord announce;
  roster repair/transfer + balance-free-agents; public tournament cards/search/
  free-agents/divisions; Discord guild search/categories/members/bot invite;
  `GET /referee/releases` env catalog; `/auth/api-keys` CRUD.

## Remaining roadmap (estimated rounds)

| Round | Focus | Areas still Partial after it | Est. |
| --- | --- | --- | --- |
| **R1** | product sheets/workspace/availability + tournament/edition/staging | — | **done** |
| **R2** | media CDN/S3 + catalogs player join search | — | **done** |
| **R3** | competition Nest leftovers (client import-scores, dual-lobby gates, bancho) + Discord slash option registration | — | **done** (osu fetch + Bancho process + draft) |
| **R4** | ops directory/guilds + notify DM/templates + roster player/team field parity | **done** | — |
| **R5** | Nest division extras + workspace Discord invite DM + media remote storage | — | **done** |

**Verdict:** R1-R5 closed. Nothing in `Partial` / `Pending`. osu! fetch-on-import, match draft/rundown, and `apps/bancho` auto-ref are wired (env-dependent; `BANCHO_FAKE` for local).

## Manager UI parity (post R5)

Aligned against archived `osutourney-manager` / `osutourney-api` with edition-owned Divisions; site content is bbxlang sheets (default templates + `site_pages`).

| Area | Status | Notes |
| --- | --- | --- |
| Edition identity + schedule Settings tabs | **done** | gamemode / winCondition / team size / roster / formation / `settings.teamIconPolicy`; registration windows + tournament start (no edition end date) |
| Structure pace + planner | **done** | Typed `editionStructureSettingsSchema` (`pace`, hasQualifiers/Groups, bracketType, `leftoverMode`, groupBypass); Schedule UI edits pace + seed bypass (seed range that skips groups); coded rounds; group stage per division (draw, tables, ties, closing) on the Groups page; format presets and preview in the wizard; play-in nodes handle extra teams without new phases |
| Round settings depth | **done** | code/type, requireFullRoster, scoringMode, poolAttempts, advancement on match_rules; dates gated when `pace=live` |
| Create edition dialog | **done** | Beyond name-only (shortName, mode, win cond, sizes) |
| Mappools dashboard detail | **done** | Shared `MappoolBeatmapsPanel` + `BeatmapCard` (list card grid kept) |
| Public mappools list + detail | **done** | Collapsible sections + card grid; `/mappools/[id]` route |
| Public schedule / staff / teams / brackets | **done** | Match cards, role-grouped staff, team cards/detail, groups board hint |
| Tournament shortName/description + division UI | **done** | Edition-owned division fields |
| Staff detail / team detail / stats / corrections | **done** | Hub links, Panel chrome, counts, lobby corrections panel |

**Contracts added/extended:** `editionPaceSchema`, `editionStructureSettingsSchema`, `editionSettingsExtrasSchema`, gamemode/winCondition/formation enums, `roundCodeSchema` / `roundTypeSchema` / `scoringMode` / `poolAttempts` on `roundMatchSettingsSchema`, typed `patchEditionStructureSchema`.
