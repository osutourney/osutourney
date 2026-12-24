# Domain model (V1)

OsuTourney **V1** uses a deliberately small domain vocabulary: the Edition
lifecycle and edition-owned Divisions are the only competitive structure.
Older Season/Phase and cross-edition movement concepts do not apply. See
[AI instructions](../ai/03-domain.md).

## Hierarchy

```
Tournament (brand, guild, settings)
└── Edition[]                       # one cycle (no Season)
    └── Division[]                  # per-Edition tier; not a global ladder
        ├── Team / Player / Staff   # per-Edition assignment state
        ├── Round → Lobby → Match
        ├── Bracket
        └── Mappool
```

## Invariants

- **Edition lifecycle:** `draft → registration → screening → assignment →
  active → completed`. Lifecycle state lives on the Edition; there is no
  Season/Phase entity, tryout stage, or separate playoff-materialization flow.
- **Divisions belong to the Edition.** Settings from another Edition may be
  used as a template, but each Edition's Divisions are independent records.
  Each Division is started manually (`pending → running → completed`) and has
  its own winner.
- **No ladder movement.** No promotions, relegations, cross-division movement,
  repechage, or automatic placement from a previous Edition.
- **Registration is divisionless.** Players and teams register with
  `division_id = NULL`; there is no `preferred_division_id`. Assignment happens
  after screening and before the Edition becomes `active`.
- **Assignment state is the source of truth** for who participates where:
  per-Edition player/staff/team assignments move through explicit states
  (e.g. invited → active → inactive/removed; see the current schema/contracts
  for exact values). No parallel membership tables and no state inferred from
  a competitive stage.
- Single roster: a player's team link is on the player assignment.
- Relation FKs use snake_case (`tournament_id`, `edition_id`, `division_id`).
- Primary keys / FKs are **bigint identity**. URLs and APIs use the same numeric
  `id` (no UUID, no parallel `sid`).
- Mutating use cases write AuditLog and/or emit DomainEvent via observers.
- Heavy work → BullMQ workers with idempotency (JobRun + `processed_events`).
- **Core hosting is free.** Donaciones ($5 USD / 30 days on a selected guild)
  unlock automation (Autoreferee concurrency, map packs, auto-schedule,
  Discord apply); they do not replace free tournament tools;
  see [billing.md](./billing.md).

## Flows

1. **Set up:** Tournament → Edition → Divisions (per Edition) → settings,
   mappool, and match rules.
2. **Register into the general pool:** players and teams register on an Edition
   with `division_id = NULL`. Registering a team creates it with its captain and
   sends an invite to each member, who joins by accepting it in **My team** (that
   also registers them). The Edition lifecycle is
   `draft → registration → screening → assignment → active → completed`.
3. **Screen:** staff approve/reject registrations. Eligibility rules (rank / PP /
   age / countries) recommend a Division fit; they do not gate on screening
   status (`requireNotScreened` removed). Recommendations never assign by
   themselves. Lobby Bancho still uses `assertNotScreened` separately.
   **Tiers and BWS** (`settings.rosterRules`, Settings → Tiers and BWS): each tier is a
   range of rank, BWS or rating, with a minimum and maximum of players per team and per map.
   BWS is `rank ^ (base ^ (badges ^ exponent))`; with it, the rank limits look at BWS.
   Ratings (o!TR or other) are typed or imported as CSV. The tier and BWS of every player
   are worked out again when the rules change. From `statsFrozenAt`, rank and badges are not
   read from osu! again for players who have them. A full tier answers `TIER_FULL`; like a
   full roster, staff can exceed it with a reason. A player without a tier can join and is
   flagged in screening (`tier_missing`). `editions.team_roster_min` is the fewest players
   a team needs. Balancing free agents deals them tier by tier.
   **Captain draft** (`staff` formation, Teams → Captain draft): staff choose captains among
   accepted players without a team, set or draw their order, and start. Order is snake or
   linear. When a turn runs out, the best player (tier metric), a random one, or nobody joins.
   Staff can pause, undo the last choice (this also pauses), and pick for a captain. A choice
   that breaks the roster or its tiers is refused; if nobody left can fill a missing tier, that
   limit is lifted. After the last turn staff review and create the teams, seeded by average
   BWS (or rank) and placed in the division of the draft. Players not picked stay free for a
   second draft, usually of another division. Only one draft per edition can be open.
4. **Assign:** hosts preview, auto-assign, or manually assign/force entries into
   Divisions. Manual and force moves require an explicit reason and write an
   audit record. Finalizing assignment requires every screened entry to have a
   Division before the Edition becomes `active`.
5. **Compete:** each Division is started manually (`pending → running →
   completed`). Rounds → Lobbies → Matches are attached to that Division;
   drafts and scores are persisted as snapshots. The Structure planner's
   `leftoverMode` chooses how teams beyond the first round capacity are
   handled: `qualifiers` keeps qualifier standings as the source of truth,
   while `bracket_nodes` creates extra play-in nodes in `bracket_nodes.state`
   (flagged `play_in`) whose winners feed real first-round slots. A single
   play-in round supports at most twice the bracket capacity; larger fields
   must use qualifiers. No phases, tryouts or cross-division links are created.
   **Bracket sizing:** capacity comes from the largest winner-round code
   (Ro32 → 32) or the division `capacity`, never from counting losers rounds.
   Double-elim losers rounds store auto codes `lr1`, `lr2`, … with
   `side: losers` (read-only in the round editor; not in capacity math).
   A bracket of `r` winners rounds has `2·(r − 1)` losers rounds, alternating
   survivors with the teams that drop from winners (`losersBracketLayout`), so `N`
   teams play `2N − 2` matches. Each losers round keeps the winners round it is
   played with in `stageCode` and copies its mappool, Bo and dates on every
   refresh, unless the host customizes it (`stageOverride`). The division setting
   `grandFinalReset` adds a second grand final, played only when the team from
   losers wins the first. The bracket `signature` carries the planner version: a
   new version rebuilds brackets that nobody has played and leaves the rest alone.
   `bracketType` / `leftoverMode` are read from the **division** (edition
   `structure` is fallback). With `leftoverMode: qualifiers` and an enabled
   qualifier round, the auto bracket stays a TBD skeleton until the seeds of the
   round are final — it must not seed the full roster. `finalizeQualifierRound`
   ranks every team of the round together, whatever lobby it played in, applies
   the top N once and stores the result in `rounds.settings.qualifier`; the
   bracket, the stats and the site read it from there.
   Qualifier lobbies are created explicitly (Matches → Qualifier lobbies).
   **Group stage:** the division setting `groupStage` (`groupStageConfigSchema`)
   holds the categories (`pools`: groups, size, destination of every place), the
   draw (`snake`, `pots`, `manual`), the tiebreakers and the maps a forfeit is
   worth. Categories take consecutive seeds; the seeds of `structure.groupBypass`
   skip the stage and go first in the bracket. Each group is a `brackets` row of
   type `group` whose nodes have no next node, so lobbies, drafts, forfeits and
   schedules work like in any other match. `syncGroupStages` draws them once the
   seeds are final (or the edition is active when there are no qualifiers) and
   stops touching them as soon as a match is scheduled or played. `rankGroup` is
   the only table: matches won, then the configured tiebreakers, for the
   dashboard and the site. The bracket stays TBD until staff close the stage
   (`finalizeGroupStage`): ties that change a destination need an order from
   staff, and the winners/losers seeds are stored in
   `rounds.settings.groupStage`. Seeds go by category, place, wins and map
   difference, moved only to avoid a first-round rematch of the same group. It
   can be reopened while the bracket is untouched. Teams that start in losers add
   losers rounds before the first drop. Divisions without `groupStage` keep
   running their groups by hand.
   **Choosing a format:** the first step of the setup wizard applies a preset
   (`buildFormatPreset`: traditional, groups, suiji, captain draft) to the edition
   and its division, and stores it in `structure.formatPreset`. Suiji also fills three
   tiers with example ranks and a T1 ban. `summarizeFormat`
   works out teams, byes, matches and warnings from any setup and `describeFormat`
   turns it into sentences: the dashboard preview and the public site use the same
   ones. When the enabled rounds change, `ensureDivisionRounds` removes the rounds
   that are no longer planned unless they have a mappool, dates or matches.
6. **Finish:** the final bracket node prefills a winner, which a host must
   explicitly confirm. Each Division has its own winner. A later Edition is a
   new set of Divisions and assignments; prior results are history.

## Host ops after registration

After draft setup, hosts advance the edition manually. The dashboard **What's
next** guide surfaces the next step in plain language. With **one division**,
**Start the tournament** (`POST /dashboard/divisions/begin-competition`)
assigns leftovers to the default division, sets the edition `active`, and
starts pending divisions — hosts do not need the assignment jargon. With
several divisions the longer path remains (placement → finalize → start each
division). Only `registration → screening` is automatic from dates.

## Portal

Edition public site content is bbxlang sheets (default templates plus `site_pages`), not HTML
documents or a block builder. Details: [site-pages-bbcode.md](./site-pages-bbcode.md).

**Public ids:** Entity `id` is the public numeric key. Nest `parseEntityId` /
resolve helpers accept decimal strings or numbers on path params and bodies.

**Draft visibility:** `/site/*` hides edition status `draft` (and public
tournament cards skip draft-only featured editions) unless `includeDrafts=true`
is explicitly granted. `/dashboard/*` always lists drafts and inactive
tournaments for the guild.

**My tourneys:** `GET /dashboard/my-tournaments` returns tournament cards where
the signed-in user is active staff and/or a registered player (drafts included
for media/status).
