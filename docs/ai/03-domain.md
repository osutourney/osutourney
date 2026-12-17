# 03 — Domain model (V1)

Canonical detail: [docs/architecture/domain.md](../architecture/domain.md).

## V1 vocabulary

V1 is deliberately small:

```
Tournament (brand / guild)
└── Edition[]                 # one cycle; each edition owns its Divisions
    └── Division[]            # per-edition competitive tier
        ├── Team / Player / Staff assignment state
        ├── Match / Round / Lobby
        └── Mappool / Bracket / Reveal
```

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
- **All map scores count for stats; not all count for the match.** Maps that
  do not count for the series (e.g. a tiebreaker after the series is decided in
  an async match) carry `match_scores.details.countsForMatch = false`; stats
  read every row and only exclude forfeited matches. Async matches share one
  series draft per bracket node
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
  with `leftoverMode: qualifiers`, seeds stay empty until qualifier advancement.
  Hosts adjust dates to postpone or advance a round. The server owns this logic
  (`refreshEditionCompetition` on round/division/edition changes plus the
  worker's per-minute pass), idempotently. Only donation-gated automations
  (auto-schedule, Autoreferee concurrency, map packs, Discord apply) are separate,
  explicit actions. Post-registration host steps are guided by the **What's next**
  checklist (not the draft Setup Wizard). Single-division editions can
  `beginCompetition` in one click (assign leftovers → active → start divisions).
- **Teams have no short name.** Teams are identified by their name; the
  `teams.short_name` column is legacy, nullable and has no unique index.
- **Core hosting is free.** Donaciones ($5 USD / 30 days on a selected guild)
  unlock automation (Autoreferee concurrency, map packs, auto-schedule,
  Discord apply); they do not replace free tournament tools;
  see [06 — Donations](./06-billing.md).

## Identity and persistence

- All PKs/FKs are **bigint identity**; site and API URLs use the same numeric
  `id`. No UUID and no parallel `sid`.
- Relation/FK fields are snake_case (`tournament_id`, `edition_id`,
  `division_id`); domain/API fields are camelCase.
- One roster: a player's team link lives on the player assignment, not a second
  membership table.
- Mutating use cases write AuditLog and/or emit DomainEvent through observers;
  heavy work goes to BullMQ workers with idempotency.

## Boundaries

- Tournament/Edition/Division settings live in `packages/features/tournament`
  and `packages/features/edition`.
- Roster/assignment state lives in `packages/features/roster`; staff capability
  checks use `@RequireStaffCapability` with country/region/division scopes.
- Entity-id routes need `edition_id`; `captain_id` is a **user** id.
- Public site content is `editions.portal` typed blocks — see
  [04 — Web](./04-web-ui-i18n.md) and
  [portal-blocks.md](../architecture/portal-blocks.md).

Do not reintroduce Season, `Edition.kind`, Phase, tryout, or movement flows
when porting behavior from older projects.
