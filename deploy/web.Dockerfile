# Next.js standalone server. Only packs what CI already compiled and tested
# (.github/workflows/ci.yml, job `image`). NEXT_PUBLIC_* were baked in by that build.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Own layer: it changes only with the dependencies.
COPY --chown=node:node apps/web/.next/standalone/node_modules ./node_modules
COPY --chown=node:node apps/web/.next/standalone/package.json ./
COPY --chown=node:node apps/web/.next/standalone/packages ./packages
COPY --chown=node:node apps/web/.next/standalone/apps ./apps
# Next to server.js, or /marketing/* and other static files 404 in production.
COPY --chown=node:node apps/web/public ./apps/web/public
COPY --chown=node:node apps/web/.next/static ./apps/web/.next/static

USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
