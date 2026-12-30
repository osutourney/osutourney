# `@osutourney/database`

Drizzle schema, migrations, and DB client helpers for Postgres.

## Imports

`@osutourney/database` has the client and helpers. Tables come from the module that
writes them: `@osutourney/database/<owner>` (see `src/owners/`).

## Requirements

- Postgres reachable via root `.env` (`DATABASE_URL` / related keys)
- `pnpm install` at repo root

## Run alone

```bash
pnpm db:generate   # drizzle-kit generate
pnpm db:migrate    # apply migrations
pnpm db:studio     # Drizzle Studio
```

Or via filter:

```bash
pnpm --filter @osutourney/database generate
pnpm --filter @osutourney/database migrate
pnpm --filter @osutourney/database studio
pnpm --filter @osutourney/database test
```

## Docs

- [Database ops](../../docs/operations/database.md)

License: `LicenseRef-Osutourney-Community-1.0`.
