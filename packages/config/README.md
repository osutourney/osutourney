# `@osutourney/config`

Central env loading and Zod validation for Bun apps (`api`, `ws`, `worker`,
`bancho`). Apps should not invent parallel env parsers.

## Requirements

- Repo root `.env` (Bun apps use `bun --env-file=../../.env`)

## Use

```ts
import { loadEnv } from "@osutourney/config"
const env = loadEnv(process.env)
```

## Run alone

```bash
pnpm --filter @osutourney/config test
pnpm --filter @osutourney/config lint
```

See root `.env.example` and [docs/development/getting-started.md](../../docs/development/getting-started.md).

License: `LicenseRef-Osutourney-Community-1.0`.
