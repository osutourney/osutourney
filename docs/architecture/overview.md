# Architecture overview

**OsuTourney v1** — backend processes are **independent** (never one Node process for API+WS+worker+bancho). The Next.js frontend is a separate app in the same monorepo and Swarm stack.

| Process | App | Role |
|---------|-----|------|
| REST API | `apps/api` | HTTP NestJS, enqueue jobs, read/write DB |
| WebSocket | `apps/ws` | Socket.io + Redis adapter |
| Worker | `apps/worker` | BullMQ consumers, idempotent jobs; services `worker`, `discord` and `ratings` (`WORKER_ROLE`) |
| Bancho | `apps/bancho` | Gateway routes IRC commands; sticky lobby workers own one broker session per `edition:<id>` (`BANCHO_ROLE`) |
| Web | `apps/web` | Next.js App Router (React 19), public UI |

Shared packages live under `packages/` (`autoreferee`, `config`, `database`, `contracts`, `domain-kit`, `queue`, `coalesce`, `observability`, `features/*`, plus web: `ui`, `tokens`, `i18n`, `portal`, `api-client`). Bancho match FSM is the internal package `packages/autoreferee`, linked into sibling apps with `workspace:*`.

Horizontal scale: replicas of each app behind Nginx Proxy Manager. Redis backs Socket.io multi-instance and BullMQ. Postgres primary for writes; optional replicas for reads via `dbWrite` / `dbRead`.

Heavy work never runs on the request path — enqueue a job.

## Resource REST vs view REST

Public site reads use two REST shapes (Zod in `packages/contracts`, no GraphQL):

| Kind | Purpose | Examples |
|------|---------|----------|
| **Resource** | CRUD / single-entity lists for dashboard and deep links | `GET /site/editions/:id/teams`, `GET /site/competition/editions/:id/matches`, `GET /site/mappools/:id/beatmaps` |
| **View (composite)** | One round-trip for a page that used to fan out N resource calls | `GET /site/editions/:id/site-bundle`, `GET /site/competition/editions/:id/brackets-bundle`, `GET /site/stats/editions/:id/stats-bundle`, `POST /site/tournament-cards` |

Rules:

- Mutations stay resource REST (`POST`/`PATCH`/`DELETE` + Zod).
- View endpoints aggregate in the API (parallel queries / joins); clients must not reassemble the same page with many XHRs.
- Mappool lists accept `?includeBeatmaps=1` so rounds/embeds avoid beatmap N+1.
- Realtime stays Socket.io (`apps/ws`); invalidate the view query key (e.g. `site-bundle`) and refetch.

Baseline (pre-bundle, static analysis): portal home ~10–26 HTTP; brackets serial per-division brackets then nodes; rounds N beatmap fetches. Target: 1 data round-trip per view (+ layout).

Web details: [docs/web/](../web/).
