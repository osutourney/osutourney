# `@osutourney/api`

HTTP API (NestJS + Bun). Auth, dashboard, tournament/edition CRUD, roster,
competition, media, Discord bot webhooks, and feature modules — **no** Socket.io
and **no** heavy Bancho/job work on the request path.

## Requirements

- Repo root install (`pnpm install`)
- Bun 1.1+
- Root `.env` (loaded via `bun --env-file=../../.env`)
- Postgres + Redis (`docker compose up -d postgres redis` from repo root)
- Migrated DB (`pnpm db:migrate`)

## Run alone

```bash
# from repo root
pnpm --filter @osutourney/api dev
```

Health: `GET http://localhost:3000/health` (port from env / config).

Build / typecheck / test:

```bash
pnpm --filter @osutourney/api build
pnpm --filter @osutourney/api lint
pnpm --filter @osutourney/api test
```

## Notes

- Domain logic belongs in `packages/features/*`; this app wires HTTP + adapters.
- Zod contracts live in `@osutourney/contracts`; env in `@osutourney/config`;
  schema in `@osutourney/database`.
- Full stack: [docs/development/getting-started.md](../../docs/development/getting-started.md)

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
