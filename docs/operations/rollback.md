# Rollback

Actions → Deploy → Run workflow → `image_tag` = `sha-<full commit>` of the version you want. Nothing is built or tested, so
it only takes the deploy. The commit is in the title of each run and in `git log`.

Images older than one per process (`osutourney-server`) cannot be chosen this way: revert the code instead.

bancho stays where it is; turn on `roll_bancho` to move it to that image too.

The next push to `main` goes forward again: revert or fix the code first.

A failed rollout already rolls back by itself (`failure_action: rollback` in `docker-stack.yml`).

Migrations are forward-only: a rollback does not undo schema changes. Write migrations so the previous
version of the app still works with the new schema.

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
