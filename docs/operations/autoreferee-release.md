# `@osutourney/autoreferee` — internal package versioning & smoke gate

App images (`api` / `ws` / `worker` / `bancho`) are released with monorepo git
tags — see [release.md](./release.md). This runbook covers only the **internal
workspace package** `@osutourney/autoreferee`: version bump, generated helpers,
and the smoke gate before calling it stable. There is no separate public
repository to sync to.

## Gate

Do **not** bump to `1.0.0` until all of the following are green:

1. Live smoke checklist — [local-smoke.md](../../packages/autoreferee/docs/operations/local-smoke.md)
   (`fake: false`, IRC creds, `OSU_CLIENT_*` on the host score path).
2. `pnpm --filter @osutourney/autoreferee test` green.
3. Helper drift check green: `pnpm autoreferee:check-helpers`.
4. Host bridge test green: `pnpm --filter @osutourney/bancho test`.

## Steps

```bash
# 1. Regenerate the internal copy of score helpers from the sibling rules and contracts packages
pnpm autoreferee:codegen-helpers
pnpm autoreferee:check-helpers

# 2. Bump the package version (0.1.0 → 1.0.0 when the gate is green)
#    packages/autoreferee/package.json (+ examples/local-smoke if desired)
#    Move CHANGELOG [Unreleased] → ## [1.0.0] — YYYY-MM-DD
#    Update README / docs/architecture/overview.md / docs/ai/07-bancho-autoreferee.md
#
# 3. Build + test the package and its host
pnpm --filter @osutourney/autoreferee build
pnpm --filter @osutourney/autoreferee test
pnpm --filter @osutourney/bancho test

# 4. Commit the version + generated helper changes with the monorepo tag/release
```

Because sibling apps link the package with `workspace:*`, the app build picks up
the new version inside the same monorepo. npm publication is not part of this
runbook; if it is ever needed, agree the terms in writing first (the license
requires written authorization for commercial distribution).

## Versioning policy

| Range | Meaning |
| --- | --- |
| `0.x` | Unstable API — current until the live smoke gate is green |
| `1.0.0+` | Production-proven; breaking changes require a major bump |

## Generated helpers

`packages/autoreferee/src/score/from-contracts.ts` is an internal generated copy
of `packages/rules/src/mod-score.ts` and `packages/contracts/src/fm-rules.ts`. Regenerate
with `pnpm autoreferee:codegen-helpers`; CI blocks drift with
`pnpm autoreferee:check-helpers` in [CI](../../.github/workflows/ci.yml). Do not edit
the generated file by hand.

## License note

The package is covered by the **OsuTourney Community License 1.0**
(`LicenseRef-Osutourney-Community-1.0`). Preserve `LICENSE` and `NOTICE`, keep
attribution, and do not relicense it. See [docs/legal/license.md](../legal/license.md).

---

AI conventions: [AGENTS.md](../../AGENTS.md) · [docs/ai](../../docs/ai/README.md).
