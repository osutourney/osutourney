# Release

OsuTourney **v1** ships from this monorepo. Server deploys are driven by
**per-app `package.json` versions** on push to `main`. Global git tags `v*` are
only for changelog cuts and/or the Referee desktop GitHub Release.

## Flow (USA, automatic)

1. PR → **CI**.
2. In the same PR, bump `version` in each affected app under `apps/{api,ws,worker,bancho,web}/package.json`.
   Unchanged apps keep their version and are **not** rebuilt.
3. Merge to `main`.
4. Workflow **Release** ([`release.yml`](../../.github/workflows/release.yml)):
   - **meta**: `scripts/versioned-apps.sh` compares each app version to the parent commit.
   - **build**: one matrix leg per bumped app → reusable
     [`_build-image.yml`](../../.github/workflows/_build-image.yml) → GHCR
     `:<app-version>` and `:sha-…`. If any leg fails, nothing is deployed.
   - **deploy**: one SSH session runs `scripts/deploy.sh api:1.12.1 web:1.12.0 …`
     (stack sync, migrations, parallel `docker service update`).

Manual (build only): Actions → Release → `skip_deploy=true`.

Manual (rebuild and roll everything at current package.json versions): Actions → Release → `force_all=true`.

### Bootstrap (empty / recreated repo)

The first commit on `main` has no parent. `versioned-apps.sh` then treats the
set as **force all** once (all five server apps). Before that push, configure
Environment **`usa`**, repo Variables, and manager GHCR login — see
[github-environments](github-environments.md). If secrets are not ready yet, push
with Actions disabled, or run Release once with `skip_deploy=true` after the
images exist.

### Global tags (changelog / referee)

```bash
git tag v1.12.0
git push origin v1.12.0
```

Does **not** trigger the server Release workflow. Use the same tag when publishing
Referee desktop (see [referee-desktop](referee-desktop.md)).

Rollback on the manager: [rollback](rollback.md).

Details: [update-deploy](update-deploy.md).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
