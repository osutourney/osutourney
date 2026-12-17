# AI instructions index

Vendor-neutral conventions for OsuTourney. Entrypoint:
[AGENTS.md](../../AGENTS.md). Editor folders (for example `.cursor/rules/`)
only **point** here — they must not copy these rules.

| Topic | Covers |
| --- | --- |
| [01 — Architecture & boundaries](./01-architecture.md) | Stack, processes, DDD, package ownership, naming, generated code |
| [02 — Development workflow & code style](./02-development.md) | Early returns, DRY/helpers, SOLID-as-practiced, Zod, Vitest, commits |
| [03 — Domain model (V1)](./03-domain.md) | Edition lifecycle, Divisions, assignment, winner confirmation |
| [04 — Web, UI & i18n](./04-web-ui-i18n.md) | BEM/no Tailwind, shells, SSR/SEO, forms, portal, realtime, en+es |
| [05 — Operations & delivery](./05-operations.md) | Local/CI/deploy, ops admin, Discord, media, osu! API |
| [06 — Donations & free access](./06-billing.md) | Free core + donor unlocks |
| [07 — Bancho & autoreferee](./07-bancho-autoreferee.md) | Host vs engine, IRC broker, generated helpers |
| [08 — Security, audit & concurrency](./08-security-audit.md) | Secrets, cookies/CORS, uploads, audit, workers, LWW |
| [09 — Legal & license](./09-legal.md) | License, attribution, commercial auth, CLA |

## How to use

1. From [AGENTS.md](../../AGENTS.md), open **only the one topic** above that
   matches your task. Do not load the full set “just in case”.
2. Follow that topic’s link into `docs/architecture/`, `docs/web/`,
   `docs/operations/`, or `docs/legal/` **only when you need the detail**.
3. When a convention changes, update this topic **and** the relevant `docs/`
   page in the same PR. Never paste conventions into a second editor rule file.

These are engineering conventions, not legal advice; [LICENSE](../../LICENSE)
controls legal questions.
