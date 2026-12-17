# Feature packages

Bounded contexts under `packages/features/<name>`. Each package owns application
use cases, domain rules, and infrastructure adapters behind ports. Nest modules
in `apps/*` only compose and expose HTTP / jobs / Bancho host wiring.

## Inventory

| Package | Concern |
| --- | --- |
| `audit` | Audit trail writers |
| `bancho-bot` | Bancho orchestration (affinity, failover, queues) — not the FSM |
| `billing` | Donations / donor unlocks |
| `catalogs` | Shared catalogs |
| `competition` | Matches, lobbies, draft actions, scores |
| `contributor` | Contributor / CLA surfaces |
| `discord-bot` | Discord bot presence & guild ops |
| `edition` | Editions, portal, IRC config, branding freeze |
| `identity` | Users, OAuth, sessions |
| `ladder` | Ladder / ranking helpers |
| `mappool` | Mappools & beatmaps |
| `media` | Uploads / CDN paths |
| `notify` | Notifications |
| `operations` | Platform ops admin |
| `product` | Product / marketing helpers |
| `reveal` | Reveal / hidden surfaces |
| `roster` | Staff, players, teams, capabilities |
| `staging-access` | Staging gate |
| `stats` | Stats / export |
| `tournament` | Tournaments, divisions, assignment |

## Run tests for one package

```bash
pnpm --filter @osutourney/<name> test
pnpm --filter @osutourney/<name> lint
```

Package names match the folder (e.g. `@osutourney/edition`).

## Docs

- Domain V1: [docs/architecture/domain.md](../../docs/architecture/domain.md)
- Add a feature: [docs/development/add-feature.md](../../docs/development/add-feature.md)
- Style / ports: [docs/ai/02-development.md](../../docs/ai/02-development.md)

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
