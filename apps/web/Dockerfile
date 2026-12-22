# syntax=docker/dockerfile:1.7
# Build from monorepo root:
#   docker build -f apps/web/Dockerfile \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.osutourney.com \
#     --build-arg NEXT_PUBLIC_WS_URL=https://ws.osutourney.com \
#     --build-arg NEXT_PUBLIC_APP_URL=https://osutourney.com \
#     -t osutourney-web .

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
    pnpm install --frozen-lockfile --filter @osutourney/web...

FROM base AS build
COPY --from=deps /app /app
COPY . .

ARG NEXT_PUBLIC_API_URL=https://api.osutourney.com
ARG NEXT_PUBLIC_WS_URL=https://ws.osutourney.com
ARG NEXT_PUBLIC_APP_URL=https://osutourney.com
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_WS_URL=$NEXT_PUBLIC_WS_URL \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production

RUN pnpm --filter @osutourney/web... build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# Standalone server lives at apps/web/server.js — public must sit next to it
# (not /app/public), or /marketing/* and other static files 404 in production.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

USER nextjs
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
