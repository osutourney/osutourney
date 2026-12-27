# api, ws, worker and bancho; docker-stack.yml picks the process with `command`.
# Only packs what CI already compiled and tested (.github/workflows/ci.yml, job `image`):
# dist/ folders, and the production dependencies of a pruned workspace in .image/json.
# Its .dockerignore lists what gets in.
FROM oven/bun:1.2-slim
WORKDIR /app
ENV NODE_ENV=production

# Own layer: it changes only with the lockfile, and it is most of the image.
COPY .image/json/node_modules ./node_modules
# Links between the packages of the monorepo, and the versions that could not be shared.
COPY .image/json/package.json ./
COPY .image/json/packages ./packages
COPY .image/json/apps ./apps
COPY packages ./packages
COPY apps ./apps
