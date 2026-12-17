# Packages

Internal workspace libraries for the OsuTourney monorepo. Apps consume them with
`workspace:*`. They are not separately versioned for public npm (except the
documented path for `@osutourney/autoreferee` if ever published).

## Shared platform

| Package | Role |
| --- | --- |
| [`config`](config) | Env loading / Zod env schema |
| [`contracts`](contracts) | Shared Zod DTOs + pure helpers (`z.infer`) |
| [`database`](database) | Drizzle schema + migrations |
| [`domain-kit`](domain-kit) | Shared domain utilities (crypto, etc.) |
| [`queue`](queue) | BullMQ helpers |
| [`api-client`](api-client) | HTTP + auth + realtime client for web/desktop |
| [`i18n`](i18n) | Locale catalogs + helpers (`en`/`es`) |
| [`tokens`](tokens) | Design tokens CSS (colors, base, seasonal) |
| [`ui`](ui) | React kit (Base UI + BEM, no Tailwind) |
| [`portal`](portal) | Portal block runtime / styles |
| [`observability`](observability) | Logging / metrics hooks |
| [`coalesce`](coalesce) | Coalescing / debounce helpers |
| [`autoreferee`](autoreferee) | Bancho match referee FSM + IRC client |

## Feature modules (`packages/features/*`)

DDD-style bounded contexts (application + domain + infrastructure ports). Wired
by `apps/api`, `apps/worker`, and `apps/bancho` — see
[`features/README.md`](features/README.md).

## Conventions

- Zod at edges; types via `z.infer` from `@osutourney/contracts`.
- Unit tests: Vitest with mocked ports (no real Postgres/Redis).
- Generated: `packages/autoreferee/src/score/from-contracts.ts` — regenerate with
  `pnpm autoreferee:codegen-helpers`; never hand-edit.
- AI boundaries: [docs/ai/01-architecture.md](../docs/ai/01-architecture.md).

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../LICENSE).
