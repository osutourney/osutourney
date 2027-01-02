# 03 — Domain model (V1)

Canonical detail: [docs/architecture/domain.md](../architecture/domain.md).

## V1 vocabulary

V1 is deliberately small:

```
Tournament (brand; owned by a user, works in a Discord server)
└── Edition[]                 # one cycle; each edition owns its Divisions
    └── Division[]            # per-edition competitive tier
        ├── Team / Player / Staff assignment state
        ├── Match / Round / Lobby
        └── Mappool / Bracket
```

- **A tournament owns its Discord server**, not the other way round: `tournaments.main_guild_id`
  is optional, free and can change. `tournaments.owner_user_id` is whoever created it; the owner and
  the admins of the linked server keep full control. `/dashboard` lists the tournaments a user runs,
  `/my-tourneys` only the ones they play. API keys, support tickets are still keyed by
  server.
- **Edition is the only periodicity concept.** Its lifecycle is
  `draft → registration → screening → assignment → active → completed`.
- **Divisions belong to the Edition**, not a tournament-stable ladder. A new
  edition defines its own divisions and can reuse names/settings as templates.
  Each division starts manually (`pending → running → completed`) and has its
  own winner: the final bracket node prefills a winner that a host must
  explicitly confirm.
- **Registration is divisionless.** Players/teams register with
  `division_id = NULL`; there is no `preferred_division_id`. Assignment happens
  after screening and before `active`. Eligibility rules recommend a division
  fit; manual override/force requires an explicit reason and an audit record.
- **One division or several** (`modules.multiDivision`, per edition; off by default and for
  every new edition, turned on only by the host). With one, the division is not shown (the
  dashboard's `divisions` page reads as Competition) and accepted entries join it on their own
  (`assignToSingleDivision`, worker pass), at any stage and ignoring capacity. Switching works until
  the competition starts (`setDivisionMode`): going back to one keeps the chosen division, moves the
  roster there and deletes the others with their rounds, brackets, lobbies and matches. Brackets and
  groups do not depend on this function.
- **Assigning divisions.** Only accepted entries are pending. A team takes its players with it, and a
  player with a team follows the team. Capacity counts teams (players only when the edition has none).
  The winner must be a team of that division.
- **Edition status** moves only along valid steps, also through the generic `PATCH`. Opening
  registration with dates that already passed is refused (`REGISTRATION_DATES_PAST`).
- **No phases, tryouts, promotions, relegations, cross-division movement,
  repechage, playoff-materialization flows, or ladder movements.** Do not add
  these to V1 docs or new V1 domain code. Team formation is only
  `players` (self-serve) or `staff` (host-built); legacy
  `captain`/`open`/`assigned` normalize to those two.
- Legacy tryout APIs stay empty/read-only stubs for old clients; there is no
  tryout UI, role (`tryout_host`), or capability (`manageTryouts`) in V1.
- **Assignment state is the truth for participation.** Players, staff, and team
  membership are represented by an explicit per-edition assignment state
  (invited → active → inactive/removed, with the exact values taken from the
  current schema/contracts). Do not create parallel membership tables or infer
  enrollment from a registration stage.
- **Screening appeals gate the start.** An edition cannot leave `assignment`
  for `active` while any screening appeal is `pending`
  ([screening appeals](../architecture/screening-appeals.md)).
- **One explanation of the format.** `summarizeFormat` / `describeFormat`
  (`@osutourney/contracts`) are the only source of match counts, warnings and the
  text players read. Presets live in `format-presets.ts`; a preset only fills
  existing settings, no other code may branch on its id.
- **Groups seed the bracket.** With `division.settings.groupStage` the app draws the
  groups (`brackets.type = 'group'`, nodes without next), `rankGroup`
  (`@osutourney/contracts`) is the only standings function, and the bracket is TBD
  until staff close the stage. Never rank groups anywhere else, and never treat a
  group bracket as the elimination tree (`isGroupBracket`). Details:
  [domain](../architecture/domain.md).
- **All map scores count for stats; not all count for the match.** Maps that
  do not count for the series (e.g. a tiebreaker after the series is decided in
  an async match) carry `match_scores.details.countsForMatch = false`; stats
  read every row and only exclude forfeited matches. Async matches share one
  series draft per bracket node
  ([match draft](../architecture/match-draft.md)).
- **The draft score comes from the map winners** recorded on its play phases, never from a counter
  alone; done entries can be corrected in place, and a second ban phase is optional
  ([match draft](../architecture/match-draft.md)).
- **Automatic by default.** Everything that can be derived is derived: creating a
  Division creates its Rounds (planner qualifiers/groups plus bracket rounds sized
  by the division capacity, falling back to Ro16→Final); a Round's status follows
  its dates and the Edition state (no manual `Start round`; no planner dates means
  every round starts with the Edition); the bracket is a skeleton of the active
  bracket rounds even with no teams and re-seeds itself while nothing has been
  played or scheduled, and trims leading rounds once started with too few teams.
  Capacity comes from winner-round codes / division capacity (losers rounds never
  inflate `2 ** roundCount`; double-elim losers get read-only auto codes `lr1`,
  `lr2`, … plus `side: losers`); division `bracketType` wins over edition structure;
  with `leftoverMode: qualifiers`, seeds stay empty until the **qualifier round** is
  final (every team of the division played, the round finished, or staff closed it).
  Seeding is per round and per team, never per lobby. A losers round inherits its
  mappool, Bo and dates from the winners round in `settings.stageCode` unless
  `stageOverride` is set.
  Hosts adjust dates to postpone or advance a round. The server owns this logic
  (`refreshEditionCompetition` on round/division/edition changes plus the
  worker's per-minute pass), idempotently. Only licensed looks and room
  (auto-schedule, Autoreferee concurrency, map packs, Discord apply) are separate,
  explicit actions. Post-registration host steps are guided by the **What's next**
  checklist (not the draft Setup Wizard). Single-division editions can
  `beginCompetition` in one click (assign leftovers → active → start divisions).
- **Teams have no short name.** Teams are identified by their name; the
  `teams.short_name` column is legacy, nullable and has no unique index.
- **Core hosting is free**; edition credits add room, never a basic
  ([06 — Billing](./06-billing.md)).
- **Joining a team takes both sides.** In `players` formation, a captain invites or a
  player asks to join (`team_invites`; `invited_by = user_id` marks a request) and the
  other side accepts, only while registration is open. Nobody is registered or placed on
  a team by another player. The roster cap (`rosterCap`) holds everywhere; staff may
  exceed it only with a `reason`, which goes to the audit log.
- **Tiers, BWS and roster composition** live in `editions.settings.rosterRules`
  (`rosterRulesSchema`, `packages/contracts/src/roster-rules.ts`; the logic over it in `packages/rules/src/roster-rules.ts`) and only there: read them
  with `readRosterRules`, and use `rosterBlock`, `teamComposition` and `rosterMin` instead
  of counting players again. `players.tier` and `players.bws` are derived
  (`derivePlayerStats`); a tier set by staff carries `profile.tierManual`. A skill tier is
  not a Division.
- **Captain drafts** (`team_drafts`, `TeamDraftService`) exist only in `staff` formation and
  are a tool, not a phase of the Edition. The draft row holds the turn and is locked on every
  change; the worker (`roster.draft-turn`) only ends turns that ran out, and `apps/ws` only
  announces. Teams do not exist until staff finish the draft.
- **Team sheet editors** (`teams.editorPlayerIds`): every player of the team edits the sheet; only the
  captain and the editors generate lineups. The captain grants and revokes it.
- **One roster:** a player's team link lives on the player assignment, not a
  second membership table.

## Boundaries

- Tournament/Edition/Division settings live in `packages/features/tournament`
  and `packages/features/edition`.
- Roster/assignment state lives in `packages/features/roster`; staff capability
  checks use `@RequireStaffCapability` with country/region/division scopes.
- **Only active and published reaches the public site and team sheets.** A round turned off
  (`isRoundActive`, contracts) takes its matches, lobbies, bracket nodes, scores and stats with it
  (`site-rounds.ts` in the API, `site*` readers in `features/stats`); a mappool counts once published,
  and stats follow the visibility of their round. Team sheets linked to an edition filter on read and only
  sync published pools (`sheet-visibility.ts` in `features/product`); their UI reads the `/site`
  endpoints, never the dashboard ones. Stored team notes stay and come back with the pool. A sheet
  with no edition adds its own rounds and maps freely, with the beatmap form of mappools.
- **Star ratings follow the slot.** `beatmaps.star_rating_mods` is what osu! gives for the
  mods of the slot (`modsFromSlot`; the chosen ones in SP/HP, none in NM/FM/TB). It is null
  while unknown: views fall back to `star_rating` and the worker job
  `mappool.refresh-star-ratings` (every 5 min, needs `OSU_CLIENT_*`) retries it hourly.
  `metadata` keeps the base BPM, length, CS, AR, OD and HP; show them with
  `playedBeatmapStats` (contracts).
- **A lobby role is only for who has it on staff.** Referee, streamer and caster each take their
  own role (hosts hold the three). Claiming and assigning both check it
  (`STAFF_ROLE_REQUIRED`); the dashboard offers only what the viewer or the person assigned can be.
- **A pool has one map per slot.** Proposals live apart (`mappool_suggestions`) until selected;
  taking an occupied slot needs `replace: true` (`409 SLOT_TAKEN`). A played map is retired with a
  reason, never deleted (`409 BEATMAP_PLAYED`); see
  [community and ratings](../development/community-and-ratings.md).
- **Maps are played in the mode of the edition.** Mappool rows carry `gamemode` (the edition's);
  `metadata.mode` is the one the map was made for. An osu! map in another mode is a convert:
  osu! rates it with that `ruleset` and `!mp map <id> <mode>` loads it. Maps of any other mode are
  refused (`canPlayBeatmap`). Changing the `gamemode` clears `star_rating_mods` so the worker
  asks again. Stats a mode lacks are null (`difficultyStatsOf`); mania shows keys instead of CS.
- Public site content is bbxlang sheets (default templates + `site_pages`) — see
  [04 — Web](./04-web-ui-i18n.md) and
  [site-pages-bbcode.md](../architecture/site-pages-bbcode.md).

Do not reintroduce Season, `Edition.kind`, Phase, tryout, or movement flows
when porting behavior from older projects.

## Match results

- A match ends in one place, `settleLobbyResult` (`competition/application/match-result.ts`):
  the draft score that reached first-to, else the maps won. It writes the winner on the node and
  on its matches and advances the bracket. The Autoreferee calls it when it finishes; staff call it
  with "Finish match". Without a clear winner the lobby closes and staff pick it on the bracket.
- A forfeit in a lobby or on the node, and a winner picked by hand, also update both.
- A decided winner cannot change once the match it feeds was decided, and "regenerate" refuses a
  bracket with results or scheduled matches. Importing scores again keeps staff corrections.
- An edition starts as `draft`, with a default division and its creator as host, from the website
  and from `/edition create`. A status change applies only over the status it was checked against.
- A division cannot be deleted once its edition is `active` or later.
- Automatic approval only takes undecided players; reverting a screening returns the player to
  `registered`. A team with played matches cannot be deleted.
- Node lobbies exist before their teams are known: `updateNodeState` copies the teams to the lobbies
  and matches of the node (`syncNodeTeams`). Never write `bracket_nodes.state` past the repository.

- `match_scores.beatmap_id` is our beatmap, found by osu! id in the pool of the match. A map that is
  not in the pool is a warmup: it has no beatmap and gives no point. A tie gives no point either.
  Changing a player score recounts the team score and the winner of the map (`recountMap`).

## Match times and team links

- A schedule request belongs to the team's next match, or to a qualifier lobby. Only the captain of
  the **other** team of that match (or staff) accepts it; approval moves the match and its lobbies.
- Players of the edition team cannot be taken off its team sheet (`TEAM_MEMBER`): they come and go with
  the roster. Only guests are removed there, and a settings edit never changes who is in the sheet.
- A workspace open link joins the edition team only while registration is open, players form the
  teams, and there is room under the roster size and tier rules. A personal workspace invite follows the
  same rules and is answered at `/sheets/workspace-invites/<workspaceId>`; the sender is always the
  signed-in user.

## Staff events, match links and teams

- Staff change the teams of a match while it is undecided (`PUT …/matches/:id/teams`); an
  Autoreferee match with an open room refuses it.
- A match keeps several stream and VOD links (`PUT …/matches/:id/links`, streamers too): the
  public site shows the latest stream and every VOD. A mappool keeps showcase and stream links.
- An edition event (`edition_events`, owned by `community`) has a kind (presets), times, links
  and an audience: `followers`, or `participants` (players and staff as well). Hidden ones are
  neither public nor told. Followers get DMs when it is set, moved or cancelled, 15 minutes
  before and when it starts.
- The worker mirrors published events to the scheduled events of the edition's Discord server on
  the follows tick: it creates, edits, completes or cancels them. A 4xx refusal is kept on the
  event (`discordError`) and not retried until it changes. An event Discord still shows cannot be
  deleted: cancel it first.
- An event may name a channel of that server and a role: it is posted there, mentioning only that
  role, at the same moments followers hear of it. The channel must belong to the edition's server.
- `GET /site/editions/:id/events/calendar.ics` (on the site, `…/editions/:id/calendar.ics`) lists
  dated matches, without hidden ones, and published events.
- Two hours after a played match with an assigned streamer ends without a VOD, the main streamer
  gets one DM. Matches without a streamer and forfeits ask for nothing.
- Someone who leaves a role that others still hold makes the staff shift sweep tell those
  substitutes; an emptied role is offered as a vacancy. The dashboard marks who is assigned to two
  lobbies starting less than an hour apart (same edition only).

## Rule changes mid-edition

Each edition holds its own rules. Once a player is registered (not rejected or withdrawn),
game mode, team size and team formation are locked (`RULES_LOCKED`). Roster limits, rank
limits and countries stay editable: the dashboard first asks `POST …/editions/:id/rules-impact`
how many players and teams would stop complying (edition rules including the PP limit, or one
division's rules with `division_id`), and confirms. Nobody is removed. Match rules
stay editable.

## Rank and PP limits

osu! rank: lower is better. Everywhere (screening, divisions, directory, public pages)
`minRank` is the best rank allowed and `maxRank` the worst. PP is only what is saved as PP:
a player or team without it has none, never their rank.
