# Getting started (local)

Canonical local bootstrap for the monorepo. Product links and license live in
the [root README](../../README.md); per-process detail lives in each app’s
`README.md`.

## Prerequisites

- Bun 1.5+
- Node 26 (`.node-version`) / pnpm 12 (`packageManager` in root `package.json`)
- Docker + Docker Compose (Postgres + Redis)
- Optional: Rust + OS deps for [`apps/referee`](../../apps/referee/README.md)

## Setup

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres redis
pnpm db:migrate
pnpm dev          # api + ws + worker + bancho (Turborepo)
pnpm web:dev      # Next.js on :5173 (separate terminal)
```

Each Bun app loads the **repo-root** `.env` via `bun --env-file=../../.env`.

| Process | Check |
| --- | --- |
| API | `GET http://localhost:3000/health` |
| WS | `http://localhost:3001` |
| Worker | BullMQ consumers (see logs) |
| Web | `http://localhost:5173` — set `apps/web/.env.local` (`NEXT_PUBLIC_API_URL`, `_WS_URL`, `_APP_URL`) |

Login locally: register `http://localhost:3000/auth/osu/callback` in an osu! OAuth
app and set `OSU_*` in root `.env`. To link Discord, register
`http://localhost:3000/auth/discord/callback` and set `DISCORD_*`.

## Run one app

```bash
pnpm --filter @osutourney/api dev
pnpm --filter @osutourney/ws dev
pnpm --filter @osutourney/worker dev
pnpm --filter @osutourney/bancho dev
pnpm --filter @osutourney/web dev
pnpm --filter @osutourney/referee tauri:dev
```

Useful root scripts: `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm db:*`,
`pnpm i18n:check`, `pnpm autoreferee:check-helpers`, `pnpm grep:no-tailwind`, `pnpm boundaries:check`.

## Docs

- [Docs index](../README.md)
- [Architecture overview](../architecture/overview.md)
- [AI conventions](../../AGENTS.md) · [docs/ai](../ai/README.md)
