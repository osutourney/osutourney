# OsuTourney

Tournament platform for [osu!](https://osu.ppy.sh): editions, divisions, mappools,
draft, Bancho autoreferee, Discord ops, and a branded staff/player web app.

Built and maintained by **Lehenna S.A.S. de C.V.**

## Links

| | |
| --- | --- |
| Platform | [https://osutourney.com](https://osutourney.com) |
| API | [https://api.osutourney.com](https://api.osutourney.com) |
| Realtime | [https://ws.osutourney.com](https://ws.osutourney.com) |
| Discord | [https://discord.gg/umxN536zHB](https://discord.gg/umxN536zHB) |
| GitHub org | [https://github.com/osutourney](https://github.com/osutourney) |
| This repo | [https://github.com/osutourney/osutourney](https://github.com/osutourney/osutourney) |

## What lives here

Separate processes (never mix Socket.io into the HTTP API or heavy work onto the request path):

| App | Role |
| --- | --- |
| [`apps/api`](apps/api) | NestJS HTTP API |
| [`apps/ws`](apps/ws) | Socket.io realtime |
| [`apps/worker`](apps/worker) | BullMQ jobs |
| [`apps/bancho`](apps/bancho) | Bancho host + IRC autoreferee |
| [`apps/web`](apps/web) | Next.js site + dashboard |
| [`apps/referee`](apps/referee) | Desktop referee (Tauri) |

Shared libraries live under [`packages/`](packages/README.md). Domain rules for V1
(Editions + Divisions, two free editions a year, one-time edition credits) are in
[docs/architecture/domain.md](docs/architecture/domain.md).

## Documentation

- **Start here:** [docs/README.md](docs/README.md)
- Local setup: [docs/development/getting-started.md](docs/development/getting-started.md)
- Architecture: [docs/architecture/overview.md](docs/architecture/overview.md)
- Ops / release: [docs/operations/release.md](docs/operations/release.md)
- AI agent conventions: [AGENTS.md](AGENTS.md) → [docs/ai/](docs/ai/README.md)

Each app and key package has its own `README.md` with purpose, requirements, and
how to run that unit alone.

## License

**OsuTourney Community License 1.0** (`LicenseRef-Osutourney-Community-1.0`).

- Full text: [LICENSE](LICENSE)
- Summary: [docs/legal/license.md](docs/legal/license.md)
- Attribution: [NOTICE](NOTICE)
- Third-party: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Attribution is mandatory. Commercial use (paid hosting, SaaS, revenue
tournaments, etc.) needs prior written authorization from Lehenna S.A.S. de C.V.
This is **not** the MIT License and is **not** OSI-approved.
