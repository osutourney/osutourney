# One image per server process (api, ws, worker, bancho); docker-stack.yml picks the file to run
# with `command`. Only packs what CI already compiled and tested: scripts/build-image.sh prepares
# the context, with this app, the packages it uses and their production dependencies.
FROM oven/bun:1.5.0-slim
WORKDIR /app
ENV NODE_ENV=production

# Own layer: it changes only with the dependencies, and it is most of the image.
COPY node_modules ./node_modules
# The packages of the monorepo this app uses, compiled.
COPY package.json ./
COPY packages ./packages
COPY apps ./apps
