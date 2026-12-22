# syntax=docker/dockerfile:1.7
FROM node:22-bookworm AS base
RUN corepack enable && corepack prepare pnpm@9.15.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/bancho/package.json apps/bancho/
COPY apps/ws/package.json apps/ws/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/api-client/package.json packages/api-client/
COPY packages/autoreferee/package.json packages/autoreferee/
COPY packages/autoreferee/examples/local-smoke/package.json packages/autoreferee/examples/local-smoke/
COPY packages/coalesce/package.json packages/coalesce/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/domain-kit/package.json packages/domain-kit/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/i18n/package.json packages/i18n/
COPY packages/observability/package.json packages/observability/
COPY packages/queue/package.json packages/queue/
COPY packages/site-templates/package.json packages/site-templates/
COPY packages/tokens/package.json packages/tokens/
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/ui/package.json packages/ui/
COPY packages/features/audit/package.json packages/features/audit/
COPY packages/features/bancho-bot/package.json packages/features/bancho-bot/
COPY packages/features/billing/package.json packages/features/billing/
COPY packages/features/catalogs/package.json packages/features/catalogs/
COPY packages/features/competition/package.json packages/features/competition/
COPY packages/features/contributor/package.json packages/features/contributor/
COPY packages/features/discord-bot/package.json packages/features/discord-bot/
COPY packages/features/edition/package.json packages/features/edition/
COPY packages/features/identity/package.json packages/features/identity/
COPY packages/features/ladder/package.json packages/features/ladder/
COPY packages/features/mappool/package.json packages/features/mappool/
COPY packages/features/media/package.json packages/features/media/
COPY packages/features/notify/package.json packages/features/notify/
COPY packages/features/operations/package.json packages/features/operations/
COPY packages/features/product/package.json packages/features/product/
COPY packages/features/reveal/package.json packages/features/reveal/
COPY packages/features/roster/package.json packages/features/roster/
COPY packages/features/staging-access/package.json packages/features/staging-access/
COPY packages/features/stats/package.json packages/features/stats/
COPY packages/features/tournament/package.json packages/features/tournament/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @osutourney/bancho...

FROM base AS build
COPY --from=deps /app /app
COPY . .
RUN pnpm --filter @osutourney/bancho... build

FROM oven/bun:1.2-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 3010
CMD ["bun", "run", "/app/apps/bancho/dist/main.js"]
