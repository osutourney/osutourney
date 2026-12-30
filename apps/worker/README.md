# `@osutourney/worker`

BullMQ worker process. Consumes queues for Discord, notify, competition side
effects, billing hooks, Bancho job enqueue/helpers, and other async work that
must stay off the HTTP request path.

## Roles

`WORKER_ROLE` picks the queues ([`src/roles.ts`](src/roles.ts)). Local default: `all`.

| Role (Swarm service) | Queues |
| --- | --- |
| `jobs` (`worker`) | health, competition, community, roster, edition, billing |
| `discord` (`discord`) | notifications and the outbox; keeps the bot online |
| `ratings` (`ratings`) | rating rebuilds, mappacks, star ratings |

The three use the same image, so a change in the worker moves all of them.

## Requirements

- Repo root install (`pnpm install`)
- Bun 1.1+
- Root `.env`
- Redis (BullMQ) + Postgres as needed by job handlers

## Run alone

```bash
pnpm --filter @osutourney/worker dev
```

```bash
pnpm --filter @osutourney/worker build
pnpm --filter @osutourney/worker lint
pnpm --filter @osutourney/worker test
```

## Notes

- Queue names and producers live with feature packages / `api` / `bancho`.
- Prefer idempotent handlers; LWW / lease rules are documented under
  [docs/ai/08-security-audit.md](../../docs/ai/08-security-audit.md).

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
