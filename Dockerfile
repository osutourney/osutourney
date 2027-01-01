# Production images, built from the source: `server` (api, ws, worker and bancho; the command
# picks the process) and `web`. The files in deploy/ only pack what CI already compiled.
FROM node:22-bookworm-slim AS tools
RUN npm install -g pnpm@9.15.0
WORKDIR /repo

FROM tools AS source
# Own layer: the packages are downloaded again only when the lockfile changes.
COPY pnpm-lock.yaml .npmrc ./
RUN pnpm fetch --frozen-lockfile
COPY . .
RUN pnpm install --frozen-lockfile --offline

FROM source AS server-build
RUN pnpm exec turbo run build --filter=@osutourney/api --filter=@osutourney/ws \
      --filter=@osutourney/worker --filter=@osutourney/bancho
# A copy of the workspace with only what those four use, with production dependencies and
# the compiled code of each package next to them.
RUN pnpm exec turbo prune @osutourney/api @osutourney/ws @osutourney/worker @osutourney/bancho \
      --docker --out-dir=/pruned \
 && cp .npmrc /pruned/json/ \
 && pnpm --dir /pruned/json install --prod --frozen-lockfile --prefer-offline \
 && for manifest in /pruned/json/packages/*/package.json /pruned/json/packages/*/*/package.json /pruned/json/apps/*/package.json; do \
      [ -f "$manifest" ] || continue; \
      dir="${manifest#/pruned/json/}"; dir="${dir%/package.json}"; \
      tar -C "$dir" --exclude=node_modules --exclude=.turbo -cf - . | tar -C "/pruned/json/$dir" -xf - || exit 1; \
    done

FROM oven/bun:1.2-slim AS server
WORKDIR /app
ENV NODE_ENV=production
COPY --from=server-build /pruned/json/node_modules ./node_modules
COPY --from=server-build /pruned/json/package.json ./
COPY --from=server-build /pruned/json/packages ./packages
COPY --from=server-build /pruned/json/apps ./apps

# NEXT_PUBLIC_* are written into the pages, so each environment has its own web image.
FROM source AS web-build
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_WS_URL
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_API_URL" && test -n "$NEXT_PUBLIC_WS_URL" && test -n "$NEXT_PUBLIC_APP_URL" \
      || { echo "Set NEXT_PUBLIC_API_URL, NEXT_PUBLIC_WS_URL and NEXT_PUBLIC_APP_URL as build variables." >&2; exit 1; }
RUN pnpm exec turbo run build --filter=@osutourney/web

FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=web-build --chown=node:node /repo/apps/web/.next/standalone/ ./
# Next to server.js, or /marketing/* and other static files 404 in production.
COPY --from=web-build --chown=node:node /repo/apps/web/public ./apps/web/public
COPY --from=web-build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
