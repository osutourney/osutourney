# `@osutourney/ws`

Realtime gateway (NestJS + Socket.io + Redis adapter). Room subscribe/unsubscribe
for lobbies, drafts, and staff surfaces. Keep this process separate from `api`.

## Requirements

- Repo root install (`pnpm install`)
- Bun 1.1+
- Root `.env`
- Redis (adapter) and usually Postgres for identity/session checks

## Run alone

```bash
pnpm --filter @osutourney/ws dev
```

Default local endpoint: `http://localhost:3001` (see env / config).

```bash
pnpm --filter @osutourney/ws build
pnpm --filter @osutourney/ws lint
pnpm --filter @osutourney/ws test
```

## Docs

- [Realtime architecture](../../docs/architecture/realtime.md)
- [Web realtime client](../../docs/web/architecture/realtime.md)

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
