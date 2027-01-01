# Coupling inventory and phased plan

Measured on the code on 2026-12-29 (`.ts`/`.tsx` files without tests). It is a static analysis:
reads across modules are counted by the tables each module imports, and the keys inside
JSON were sampled, not all enumerated.

## Where we are

The current state is in [Progress](#progress). What follows up to there is the measurement from
the start, before the phases.

What is already fine: there are no cycles between packages, apps do not import each other, `domain/` and
`application/` do not import infrastructure, and each table has a single module that writes it.
Before phase 0, `pnpm boundaries:check` only watched that, and its recorded debt was zero.

This is what it did not watch, as measured then:

| # | Coupling | Measure |
| --- | --- | --- |
| A1 | Modules that read another module's tables | 178 module–table pairs; detail in the appendix |
| A2 | Use cases and services that receive `Database` instead of a port | 97 signatures in 47 files |
| A3 | Features without `domain/application/infrastructure` layers | 17 flat; `roster` only has `domain` |
| A4 | Drizzle outside `infrastructure/` | 91 files |
| A5 | Handwritten SQL outside `database` | 136 templates in 45 files |
| A6 | Apps that build repositories by hand | 55 `new Drizzle*` in 22 files |
| A7 | Controllers with the database injected | 16 files in `apps/api` |
| A8 | Side effects outside observers | there is no observer; `domain_events` is written and only the audit reads it |
| A9 | JSON without a type shared between modules | 175 casts to `Record<string, unknown>` of `settings`, `rules`, `metadata`, in 77 files |
| A10 | `contracts` as a single package | 60 files, about 10,800 lines, 29 with logic; 357 files import it whole |
| A11 | `database` as a single package | 26 packages depend on it and see all the tables |
| A12 | Web: shared pieces that depend on features | 85 files in `components/`, `lib/` and `hooks/` |
| A13 | Web: logic inside the routes | 27 pages over 250 lines (about 10,400) |
| A14 | One configuration for all processes | a single `envSchema` of about 60 variables |
| A15 | A single server deploy | `api`, `ws`, `worker` and `bancho` come from the same image |

## Specific couplings

### Platform

- `audit` bundles four things: audit log, domain events, realtime publishing
  and cache invalidation. It also reads `editions`, `tournaments`, `users` and `jobRuns`, and decides
  which room each entity goes to. 13 packages use it.
- `queue` depends on `database` (idempotency and `jobRuns`): nothing can enqueue without Postgres.
- `ui` depends on `contracts` for the slot colors (`ui/src/lib/slot-colors.ts`).
- `config` forces each process to load everyone's configuration; 15 direct reads of
  `process.env` in 12 app files bypass the schema.
- `audit` keeps the Redis publisher and `ws` the database in global variables.

### Features

- `discord-bot` depends on 10 features and reads tables of 6 modules.
- `media` depends on 6 features and writes to tournament, edition, team, mappool and workspace to save an image.
- `product` (13 files) reads from competition, tournament, edition, mappool, roster and identity, and
  mixes team sheets, workspaces, availability and schedule requests.
- `roster` (14 files) reads from 6 modules and also writes `users` through `identity`.
- `community` mixes generic threads (comments, votes) with polls, follow-ups and places for
  opinions tied to tournaments.
- `catalogs` searches 14 tables of 8 modules.
- `identity`, which should be the base, reads `billing`, `operations` and `roster`.
- Two-way dependencies through data (no cycle in `package.json`): `competition` and
  `mappool`, `tournament` and `edition`, `roster` and `identity`.
- Writes to other modules through a direct function: `updateTeam` is called from `discord-bot`, `media`,
  `product`, `tournament` and `api`; `updatePlayer` from `edition`, `product`, `tournament` and `api`.

### Apps

- `worker` is a 631-line file with all the consumers, their rules and their repetitions;
  it also changes the state of the mappacks.
- `api`: `roster.controller` (550 lines) chains notifications, Discord roles and queues by hand;
  `build-bbx-context` (533) composes data from almost all modules.
- `bancho`: `autoreferee-host` (674) bundles the IRC room, rules, persistence and notices.
- `ws` opens its own database and queries identity and edition to authorize rooms.

### Data

- `lobby.settings` is written by `competition`, `discord-bot`, `product` and `bancho`, and holds staff, teams,
  bracket node and room state without a single schema.
- `mappool.rules` is written by `mappool` and `worker`; it holds tournament rules and the ZIP state.
- Other shared keys: `settings.team_ids`, `member_user_ids`, `home_team_id`,
  `bracket_node_id`, `rounds`, `roundBeatmaps`, `stageCode`, `discordSetup`.

### Web and referee

- `components/` imports from `features/` (`match-staff-card`, `referee-match-sheet`, `bracket-node-*`,
  `dashboard-shell`): they are screens of a feature stored as shared pieces.
- Mutual dependency between `mappool` and `settings`, and between `dashboard` and `i18n`.
- 14 features import `dashboard`: it mixes API, permissions and panel pieces.
- `referee`: no crossings between features; `App.tsx` (635) and `match-workspace.tsx` (684) concentrate too much.

## What stays coupled on purpose

- Foreign keys between modules in a single database: they give integrity. They would be removed only for the module
  that moves to another database.
- `contracts` for what crosses processes (HTTP, WebSocket, queues).
- `domain-kit`, `observability` and `tokens` as a common base.
- Report reads (catalogs, statistics, bbx context): they are allowed from a declared,
  read-only module, instead of pretending they do not cross.

## Progress

| CI rule | At the start | Now | Phase |
| --- | --- | --- | --- |
| `table-read` | 272 | 0 | 2 |
| `db-handle` | 144 | 0 | 4 |
| `raw-sql` | 106 | 0 | 4 |
| `drizzle-outside-infrastructure` | 91 | 0 | 4 |
| `app-repository` | 55 | 0 | 5 |
| `controller-database` | 24 | 0 | 5 |
| `feature-dep` | 24 | 0 | 3 and 4 |
| `app-env` | 15 | 0 | 1 |
| `web-shared-imports-feature` | 171 | 0 | 7 |

| Phase | Done | Missing |
| --- | --- | --- |
| 1 | `jobs`, `realtime`, `slots` and `rules` split out; each process validates only its configuration; `contracts` keeps what crosses processes and the pure logic is in `rules`; tables are imported from their owner (`@osutourney/database/<module>`) | nothing |
| 2 | done: each owner answers through a port and `@osutourney/wiring` or the apps connect them; no module reads other modules' tables, except the declared read modules (`catalogs`, `stats`, `ratings`, `operations`) | nothing |
| 3 | done: outbox over `domain_events` for Discord roles and DM invitations; a tournament's cache is invalidated when its change is recorded, whether it comes from the API or the bot | competition recalculations stay synchronous on purpose: the response already shows the result |
| 4 | done: rules depend on ports, queries live in `infrastructure/` and each feature's `index.ts` only re-exports | the ports (`stores.ts`, `sources.ts`) and the row type checks stay at the root |
| 5 | done: apps ask their feature for the repositories; no controller receives the database; the `worker` has one file per consumer group | nothing |
| 6 | schemas for `lobby.settings`, edition and tournament settings and the ZIP state; readers use `read*Settings`; columns migrated (below) | raw copies remain on purpose where the whole JSON is rewritten |
| 7 | done: pages are composition, long components and `referee` split by responsibility, and no cycles between features | the desktop app was tested without its native part |
| 8 | done: one image per process (`scripts/build-image.sh`), the deploy only moves the ones that change; `discord` and `ratings` are separate services; images are re-encoded in the `worker` | `bancho` stays as it was |

### Columns (migration `0034_columns`)

- `lobbies.bracket_node_id`: column generated from `settings`, with an index; it is still written in `settings`.
- Mappack state: `mappools.mappack_status`, `mappack_error` and `mappack_maps`, with the old keys copied over. Saving the rules or the cover no longer overwrites it.
- `notifications.channel` becomes `text`.
- `lobby_teams` and `lobby_staff` (migration `0035_lobby_members`): a trigger maintains them from `lobbies.settings`, which is still where they are written because the API and the installed desktop app read them there. The lists are changed with the row locked (`changeLobbySettings`), so that two writes at once do not overwrite each other.

Edition and tournament settings do not need columns: no SQL queries their keys.

## Phases

Each phase leaves everything compiling and deployable, and lowers a number that CI no longer lets go up.

### Phase 0 — Measure in CI (done)

The debt is in `scripts/boundaries-baseline.json` and can only go down.

### Phase 1 — Platform (done)

1. Split `audit` into audit, events, realtime publisher and cache counter; the caller hands over the edition, without querying it.
2. `queue` without `database`: idempotency receives a port.
3. Slot colors out of `ui` → `contracts` (they come in as a prop or theme).
4. `config` per process: common base plus each app's own.
5. `contracts` with what crosses processes; pure logic in `rules`.
6. `database` with per-module entry points, so that importing another module's table stands out.

**Done when:** `audit`, `queue` and `ui` depend on nothing they do not use.

### Phase 2 — Reads between modules

Each owner publishes reads with their own shape (port) and the others consume them. Order by how many
modules read each table: identity (`users`, 15), edition and tournament (15 and 13), roster (11),
competition (9), mappool (10).

1. `identity`: profiles by id; it stops reading billing, roster and operations.
2. `tournament` + `edition`: an "edition context" (guild, language, time zone, mode, state).
3. `roster`, `competition`, `mappool`.
4. `catalogs`, `stats`, `ratings`, `operations` and bbx remain as declared read modules.

**Done when:** A1 only contains the declared read modules.

### Phase 3 — Effects through events

1. Outbox over `domain_events` and a consumer in `worker`.
2. Notifications, Discord roles, recalculations, follow-ups and invalidations move to consumers.
3. `media` stops writing to the others: it publishes "image saved" or exposes a port that each owner implements.
4. `discord-bot` calls use cases through ports, not tables or writers.

**Done when:** no controller chains effects. High risk: it changes the order and the moment
in which things happen; it goes module by module.

### Phase 4 — Layers in the features

1. `domain/application/infrastructure` in the 17 flat ones and in `roster`.
2. Use cases receive ports (A2), Drizzle only in `infrastructure/` (A4, A5).
3. Split `product` (sheets, workspaces, availability) and `community` (threads, polls, follow-ups).

Order: `billing`, `notify`, `mappool`, `roster`, `community`, `product`, `discord-bot`, the rest.

**Done when:** A2, A3 and A4 at zero.

### Phase 5 — Thin apps

1. `worker`: one file per consumer, registered by module.
2. `api`: Nest modules receive factories from each feature (A6, A7); controllers only translate.
3. `bancho`: separate room, persistence and notices in `autoreferee-host`.
4. `ws`: authorize rooms through a port.

**Done when:** A6 and A7 at zero.

### Phase 6 — Shared JSON

1. One Zod schema per JSON (`lobby.settings`, `mappool.rules`, edition and tournament settings), written only by its owner.
2. Move to columns what is queried or what two processes write (lobby staff, mappack state), with a migration.

**Done when:** nobody casts those JSON by hand. It touches production data: forward migrations and a backup first.

### Phase 7 — Web and referee

1. Move into its feature what today lives in `components/`.
2. Split `dashboard` (API, permissions, pieces) and break `mappool`↔`settings`.
3. Pages as composition; the logic goes to its feature.
4. CI rule: `components/`, `lib/` and `hooks/` do not import `features/`.

It does not depend on phases 2 to 6; it can go in parallel.

### Phase 8 — Independent deployment

1. Image and dependencies per process; each one is deployed only if it changed.
2. With phases 1 to 5 done, decide what becomes a separate service. Candidates for having the fewest
   ties: `notify`, `media`, `ratings`, the Discord bot and `bancho`.

## Order and parallelism

`0 → 1 → 2 → 3 → 4 → 5 → 6 → 8`, with `7` in parallel from phase 0. 1 goes before 3
because events need `audit` split. Within 2 and 4, each module is an independent
change.

## Appendix: what each module reads from others

| Module | Files | Reads from (tables) |
| --- | --- | --- |
| `app:worker` | 1 | queue: jobRuns |
| `audit` | 1 | edition: editions; queue: jobRuns; tournament: tournaments; identity: users |
| `bancho-bot` | 1 | mappool: beatmaps |
| `billing` | 2 | identity: users; edition: editions; operations: platformMembers; roster: staffMembers; tournament: tournaments |
| `catalogs` | 1 | mappool: beatmaps, mappools; competition: brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: editions; roster: players, staffMembers, teams; product: scheduleRequests; identity: users |
| `community` | 6 | identity: users; edition: editions; competition: matches, lobbies; roster: players, staffMembers, teams; tournament: tournaments; mappool: mappools |
| `competition` | 7 | mappool: beatmaps, mappools; tournament: divisions, tournaments; edition: editions, phases; roster: players, teams; product: userAvailabilities; identity: users |
| `discord-bot` | 8 | competition: bracketNodes, brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: editions, phases; billing: entitlements; mappool: mappools; identity: users; roster: teams, players, staffMembers; product: scheduleRequests |
| `edition` | 2 | mappool: beatmaps, mappools; tournament: divisions, tournaments; audit: domainEvents; ladder: editionPlacements; roster: players, screenings, staffMembers; competition: rounds; identity: users |
| `identity` | 1 | billing: billingActions, entitlements; operations: platformMembers, supportTickets; roster: players, staffMembers, teamInvites, teams |
| `ladder` | 1 | tournament: divisions; edition: editions; roster: teams |
| `mappool` | 5 | competition: bracketNodes, matches, matchScores; edition: editions; roster: staffMembers; identity: users |
| `media` | 2 | edition: editions, sitePages, siteTemplates; mappool: mappools; roster: players, teams; product: teamWorkspaces, teamSheets; tournament: tournaments, divisions; community: comments |
| `notify` | 1 | edition: editions; tournament: tournaments |
| `operations` | 1 | billing: billingActions, entitlements; edition: editions; tournament: tournaments; identity: users |
| `product` | 13 | competition: bracketNodes, brackets, lobbies, matches, rounds; tournament: divisions, tournaments; edition: phases, editions; mappool: beatmaps, mappools; roster: teams, players, teamInvites; identity: users |
| `ratings` | 2 | edition: editions; competition: matches, playerScores, matchScores; roster: players, teams; tournament: tournaments; identity: users; mappool: beatmaps, mappools |
| `roster` | 14 | mappool: beatmaps, mappools; competition: bracketNodes, brackets, lobbies, matchScores, matches, refereeReleases, rounds, teamScores; edition: compositionTemplates, editions, eligibilityPolicies, phases; tournament: divisions, tournaments; product: scheduleRequests, teamSheets, teamWorkspaces, userAvailabilities; identity: users; queue: jobRuns |
| `staging-access` | 1 | identity: users |
| `stats` | 6 | mappool: beatmaps, mappools; competition: bracketNodes, matchScores, matches, playerScores, rounds, teamScores; tournament: divisions; edition: phases; roster: players, teams; identity: users |
| `tournament` | 5 | competition: bracketNodes, brackets, matches, rounds; edition: editions, phases; roster: players, screenings, teams, staffMembers; identity: users |
