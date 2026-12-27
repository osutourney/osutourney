# Third-party notices

This file lists notable third-party components used by the OsuTourney monorepo.
It is informational, not legal advice. The licenses below reflect the package
manifests at the time of writing; before redistributing a build, verify the
installed versions with your package manager (for example `pnpm licenses list`)
and include the full upstream license texts where required.

OsuTourney's own code is licensed under the **OsuTourney Community License 1.0**
(`LicenseRef-Osutourney-Community-1.0`); see [LICENSE](./LICENSE) and
[NOTICE](./NOTICE). Third-party components remain under their own licenses.

## Runtime / framework packages (npm)

| Component | License |
| --- | --- |
| `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/platform-socket.io`, `@nestjs/websockets` | MIT |
| `next`, `react`, `react-dom` | MIT |
| `@base-ui/react` | MIT |
| `@tabler/icons-react` | MIT |
| `@tanstack/react-query` | MIT |
| `@fontsource-variable/nunito-sans` / Nunito Sans font | MIT (package) / OFL-1.1 (font) |
| `zod` | MIT |
| `drizzle-orm`, `drizzle-kit` | MIT |
| `postgres` (postgres.js) | MIT |
| `ioredis`, `bullmq` | MIT |
| `socket.io`, `socket.io-client`, `@socket.io/redis-adapter` | MIT |
| `helmet`, `jose`, `reflect-metadata` | MIT |
| `recharts` | MIT |
| `rxjs`, `sharp` | Apache-2.0 |
| `typescript`, `@types/*` | Apache-2.0 (TypeScript) / MIT (types) |

## Development / tooling packages (npm)

| Component | License |
| --- | --- |
| `typescript` | Apache-2.0 |
| `turbo`, `tsup`, `tsx`, `vitest` | MIT |
| `eslint`, `typescript-eslint`, `eslint-config-prettier`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `globals` | MIT |
| `knip` | MIT |
| `@eslint/js` | MIT |

## Platform tools and services (not redistributed with application code)

| Component | License / terms |
| --- | --- |
| Node.js | MIT |
| Bun | MIT |
| pnpm | MIT |
| PostgreSQL | PostgreSQL License |
| Redis | BSD-3-Clause (plus included component licenses) |
| Docker Engine / Compose | Apache-2.0 (engine) / Apache-2.0 (Compose) |
| nginx | BSD-2-Clause |
| Cloudflare, Paddle, GitHub Actions, Grafana, Prometheus | Provided under their respective service terms; not bundled |

Workspace packages under `@osutourney/*` are first-party packages covered by
the OsuTourney Community License 1.0, not third-party dependencies.

For questions about notices, contact Lehenna S.A.S. de C.V.
