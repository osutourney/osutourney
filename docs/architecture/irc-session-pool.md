# IRC session pool

One socket per `accountKey = edition:<id>`. The broker in `apps/bancho/src/irc-session-broker.ts` owns:

- Redis lease `bancho:irc:account:<key>` with 15s heartbeat (single owner across replicas).
- `refs` (active matches) and `reservations` (upcoming matches inside warmup).
- Idle close timer (default 3 min) that never fires while refs/reservations exist.
- `!mp make` serialization in `LiveBanchoIrcClient` (FIFO) for shared sessions.

## Timeline

| Time | Event |
| --- | --- |
| `scheduledAt - 8m` | Cron `bancho.irc.warmup` → `bancho.irc.account/ensure` → one connect |
| `scheduledAt` | `start_auto_ref` promotes reservation to ref; FSM uses the same client |
| Next lobby within idle window | Same session, `refs = 2` |
| Last finish + 3m | `disconnect()` + lease release |

Credentials live in `editions.settings.irc` (encrypted). Env `BANCHO_USERNAME/PASSWORD` is fallback only. `POST /dashboard/editions/:id/irc/test` verifies credentials with a one-shot connection (or reuses the live session) and never logs the password.

Related: [bancho operations](../operations/bancho.md), [match draft](./match-draft.md), [deferred donations](./billing.md).
