# Bancho auto-referee host (`apps/bancho`)

Long-lived Bancho **host** process. Match referee **logic** lives in **`@osutourney/autoreferee`** ([`packages/autoreferee`](../../packages/autoreferee)) — custom IRC, no BanchoJS.

Development, PRs, and releases happen in this monorepo. `@osutourney/autoreferee` is an internal package consumed through `workspace:*` links; its versioning and smoke gate are documented in [autoreferee-release.md](./autoreferee-release.md).

## Boundary

| Library (`packages/autoreferee`) | This host |
| --- | --- |
| IRC client, MP commands, MatchReferee FSM | Session broker, Redis queues/affinity |
| Events: `lobby_created`, score, finished, forfeit | Persist `lobbies.externalId` + `settings.mp_url` |
| Capacity gate (in-memory) | Free edition = 2 lobbies; licensed = 4 (within `BANCHO_MAX_CONCURRENT_LOBBIES`) + Redis dispatch |
| Draft script / timers / warmups / FM gate | Edition/Round rules from Postgres |
| Live adjusted scores (`applyModMultipliers`) | Persist map scores; qualifier standings (score DESC, seed ASC); `advancement.top_n` |
| No standings / bracket knowledge | Manual import reuses same multipliers; staff may patch scores after |

Auto-ref emits **ready-to-persist** scores. After each map, host fetches osu! API (`OSU_CLIENT_*`) and dispatches `score.apply` (IRC alone is not SoT). Ranking uses the lobby win-condition metric (Score / Acc / Combo / ScoreV2); **missing or DC → 0**. Manual import (`importOsuScores`) applies the same formula unless `lobby.settings.skip_mod_multipliers`. Staff `upsertPlayerScore` afterward is never re-multiplied.

Disconnect: abort within `abortGraceSec`; after grace the map continues — team match DC = **0**; qualifier queues a **replay** after all pool runs (`!yes`/`!no`, team/sub may answer). See `packages/autoreferee/docs/architecture/disconnects-scores.md`.

Adapter: [`apps/bancho/src/autoreferee-host.ts`](../../apps/bancho/src/autoreferee-host.ts). See also [`packages/autoreferee/docs/architecture/qual-fm.md`](../../packages/autoreferee/docs/architecture/qual-fm.md).

```bash
pnpm --filter @osutourney/autoreferee build
pnpm --filter @osutourney/bancho build
```

## Roles (`BANCHO_ROLE`)

| Role | Responsibility |
| --- | --- |
| `gateway` | Routes IRC commands to the worker that owns the edition session — **no IRC socket** |
| `worker` | IRC session broker (one socket per `edition:<id>`) + affinity + lobby dispatch → `createMatchReferee` |
| `all` | Both (default local) |

## Env

| Variable | Purpose |
| --- | --- |
| `BANCHO_USERNAME` / `BANCHO_PASSWORD` | Legacy/fallback IRC creds — use edition config instead |
| `BANCHO_FAKE` | Fake IRC for local development (default off; production refuses to start with it). Without it, a session with no credentials fails |
| `BANCHO_ACCOUNT_ID` | Legacy capacity key |
| `BANCHO_MAX_CONCURRENT_LOBBIES` | Lobbies this installation autoreferees at once (default **4**) |
| `BANCHO_WORKER_ID` | Sticky id — leave unset in Swarm; SoT = container `hostname` |
| `BANCHO_HEALTH_PORT` | HTTP `GET /health` (default **3010**) |
| `OSU_CLIENT_ID` / `OSU_CLIENT_SECRET` | osu! API for `score.apply` after each map |

Swarm: see [`docker-stack.yml`](../../docker-stack.yml) + [`deploy/env/production.env.example`](../../deploy/env/production.env.example). Do not put `{{.Task.Slot}}` in `BANCHO_WORKER_ID`.

## Edition IRC session (broker)

Architecture: [`docs/architecture/irc-session-pool.md`](../architecture/irc-session-pool.md).

`editions.settings.irc` holds `username`, encrypted password, `accountKey = edition:<id>`, `host` (default `irc.ppy.sh`), `port` (default `6667`), `testStatus` and the internal tuning values `warmupMinutes` (connect 8 min before a scheduled lobby) and `idleCloseMinutes` (3 min); the two tuning values are no longer configurable in the UI. The IRC tab edits username, password, host and port. The legacy `enabled` field is optional/deprecated — credentials can exist without an edition-wide enable. Autoreferee is toggled per lobby via `lobbies.settings.autorefereeEnabled` (staff `PATCH .../lobbies/:id/autoref`). `editions.settings.playersCanEnableAutoreferee` (default false) lets captains/players enable it on their lobby. Configure IRC in **Dashboard → Edition → Settings → IRC**. Passwords are AES-GCM (`TOKEN_ENCRYPTION_KEY`) and never returned by the API. `POST /dashboard/editions/:id/irc/test` enqueues a one-shot `connect → disconnect`; an existing live session is reused instead of opening a second `NICK`.

Lifecycle: worker cron `bancho.irc.warmup` scans `lobbies.status='scheduled'` inside the warmup window with autoref enabled (lobby flag, or legacy edition `irc.enabled`) and enqueues `bancho.irc.account/ensure`. The broker keeps one socket and a refcount per account. A match at 08:00 with another at 08:15 shares the same session; it closes only after idle grace with no refs/reservations. Redis lease `bancho:irc:account:<key>` (heartbeat 15s) guarantees a single owner across replicas. `!mp make` calls on a shared session are serialized FIFO.

## MP link

On `lobby_created`, host calls `appendLobbyMpId` → `externalId` + `settings.mp_url` / `osuLobbyUrl` for staff lookup.

## Host helpers

`@osutourney/bancho-bot` is **orchestration only** (Redis affinity, failover reclaim, enqueue helpers). Referee FSM must not return there.

## Failover / IRC

- Live IRC client reconnects with backoff and re-JOINs tracked `#mp_*` channels.
- `!panic`, `!bot` and `!score` (who may use them and what happens): [07 — Bancho](../ai/07-bancho-autoreferee.md#panic-and-hand-over).
- Affinity sweep (~20s) → `failover_resume`. Host **reattaches** existing MP (`externalId` / `osuLobbyId`) via `JOIN` — never `createMultiLobby` on reclaim.
- Shutdown: the worker lets go of its matches without closing the rooms, and another worker takes them over from the snapshot. The worker id gets a per-run suffix, so a restarted container is never mistaken for the old one.
- One-off commands for a room nobody referees release the connection when they end.
- When the account is at its concurrent limit, enabling the Autoreferee answers `BANCHO_CAPACITY_EXCEEDED` and the flag stays off.
- FSM snapshot: `lobbies.settings.autoref_snapshot` + `matches.result.autoref` (current draft step, score, mapsPlayed, qualReplayQueue, `awaitingScoreApply`).

## Observability (logs + JobRuns)

Host logs (service `bancho:autoref`): `map_finished`, `score.apply.applied`, `score.apply.fetch_failed`, `map_finished.no_fetcher`, `score.apply.timeout_risk` (~15s still awaiting).

| Check | How |
| --- | --- |
| Failed jobs | `GET /dashboard/ops/job-runs?status=failed` (platform member) |
| Stuck after map | `GET /dashboard/competition/lobbies/:id/autoref` → `awaitingScoreApply` / `awaitingScoreSince` |

See [troubleshooting.md](./troubleshooting.md) for SQL greps and thresholds.

**Swarm health:** `bancho-gateway` / `bancho-worker` expose `:3010/health`; the Swarm healthcheck gates every rollout (`start-first`, automatic rollback). No Prometheus/Grafana since 1.1.0.

**Worker id check / failover ops:** on the manager, `./scripts/swarm-bancho-e2e.sh` (force-updates a worker, asserts distinct hostname-based `/health` `workerId`s). Manual mid-match: kill a task → reclaim → same `externalId`, log `reattached: true` (no new `!mp make`).

## Qualifier → bracket

1. On lobby `finished`, the host saves the last map and writes the standings of that lobby (`finalizeQualifierStandings`). They are informative: they never decide who advances.
2. The refresh of the edition (`syncQualifierRounds`, on changes and in the worker's per-minute pass) ranks the **round**: all its lobbies together, by team, with the edition's seeding method. The result lives in `rounds.settings.qualifier` (`standings`, `advanced_team_ids`, `final`).
   - `topN` is **computed**, never typed: `computeQualifierTopN` (`@osutourney/contracts`) = next-stage teams (division `settings.groupTeams` when `groups` is enabled, else first bracket round capacity from `enabledRoundCodes`) + seed bypass (`editions.settings.structure.groupBypass`, `seedTo - seedFrom + 1`). Example: Ro32 + bypass top 8 → 40; groups 80 + bypass 8 → 88.
   - `buildMatchRefereeOptions` snapshots it into `lobby.settings.advancement.topN`.
3. The seeds are final when every team of the division played and no lobby is running, when the round finishes, or when staff closes it (**Close with these teams** on the round page, `POST rounds/:id/finalize-qualifier`). Only then the bracket is seeded, in standard seed order.

## Autoreferee toggle

`PATCH .../lobbies/:id/autoref` with `enabled: false` persists the flag, flips draft mode to `manual`, and enqueues `stop_auto_ref` (FSM `detach` without `!mp close`). Failover / `start_auto_ref` refuse to run while `autorefereeEnabled !== true`.

## Dashboard API (competition)

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `lobbies/:id/standings` | Standings of one lobby |
| `GET` | `lobbies/:id/autoref` | FSM snapshot + `enabled` + replay queue |
| `PATCH` | `lobbies/:id/autoref` | Set `autorefereeEnabled`; optional `start_auto_ref` enqueue |
| `POST` | `rounds/:id/finalize-qualifier` | Close or reopen a qualifier round and seed the bracket |
| `POST` | `lobbies/:id/referee_dispatch` | Live `replay.yes/no` etc. |
| `PATCH` | `player-scores/:matchScoreId/:playerId` | Staff override (`staffOverride: true`) |
| `PATCH` | `editions/:id/match-rules` | Validated `editionMatchRulesSchema` |
| `PATCH` | `mappools/beatmaps/:id/fm-rules` | Typed `metadata.fmRules` |

## Smoke

```bash
pnpm --filter @osutourney/autoreferee example:smoke
# ops IRC only: pnpm bancho:smoke  (BANCHO_FAKE=0 + BANCHO_USERNAME/PASSWORD)
# live checklist: packages/autoreferee/docs/operations/local-smoke.md
```

**1.0 gate:** live smoke green (`fake: false` + `OSU_CLIENT_*` on host) before bump — [autoreferee-release.md](./autoreferee-release.md).

A free edition runs **2** concurrent Autoreferee lobbies and a licensed one **4**, never above
`BANCHO_MAX_CONCURRENT_LOBBIES`.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
