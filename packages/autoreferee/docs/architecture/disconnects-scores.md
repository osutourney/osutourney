# Disconnects + scores (host API)

## Scores

Bancho IRC finish often has **no** per-player scores. Flow:

1. Lib emits `map_finished` `{ mpId, beatmapId, disconnectedOsuIds, ircScores }`
2. Host fetches osu! API (`fetchLatestMapScores`) and dispatches `score.apply`
3. Lib applies multipliers, DC zeros, advances FSM
4. FakeIRC may pass scores inline (auto-`score.apply`)

Requires `OSU_CLIENT_ID` / `OSU_CLIENT_SECRET` on `apps/bancho`.

Win condition metric (Score / Accuracy / Combo / ScoreV2): that field is the ranking value. **Missing field or DC → 0** (same rule for every WC).

## Disconnect grace (leave / DC only)

- Within `abortGraceSec` after `!mp start` → bot `!mp abort`
- After grace → map continues
  - **team_match:** that player scores **0** for the map
  - **qualifier / play_all:** player is queued for **replay after all pool runs**

## Player lag abort (`!abort`)

Separate from DC grace. When the map lags / never really starts:

1. Any rostered player types `!abort` within `playerLagAbortSec` (default 120s; **not** `abortGraceSec`)
2. Requester’s team counts as yes; every other configured team needs one `!yes` / `!abort` (any player, not only captains)
3. Consensus → same abort path (no score, same map, ready again)
4. `!no` from a required team, or window expiry → vote cleared, map continues

## Qual replay

After `qualPoolRuns` complete:

1. Ask player (or teammate / sub): `!yes` to replay / `!no` → 0
2. Multiple DCs on the same map → can re-queue and retry
3. Sub: another roster player who answers `!yes` may play the slot

## Related

- [qual-fm.md](./qual-fm.md)
- Host: `apps/bancho` `map_finished` → `score.apply`

---

AI conventions: [AGENTS.md](../../../../AGENTS.md) · [docs/ai](../../../../docs/ai/README.md).
