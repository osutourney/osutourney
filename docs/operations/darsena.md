# Deploying with Dársena

The panel reads `docker-compose.yml` at the release's commit, builds the root `Dockerfile` on the server and runs each
service. A push to `main` deploys nothing.

1. Merge to `main` and publish a GitHub release.
2. In the panel, open the app and deploy that release to the environment.

- `api` runs the migrations before the services change.
- `bancho-*` get a new image only when `apps/bancho/package.json` changes version.
- Domains, secrets and `NEXT_PUBLIC_*` (build variables of `web`) are set in the panel.
- `postgres` and `redis` are services of the panel, connected to the app.
