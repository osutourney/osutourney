# Contributing

- **Develop in the monorepo** (`osutourney/packages/autoreferee`). Open PRs here;
  sibling apps consume this package through `workspace:*` links.
- CLA: see [`CLA.md`](../CLA.md) (Lehenna S.A.S. de C.V.).
- License: **OsuTourney Community License 1.0** (`LicenseRef-Osutourney-Community-1.0`)
  with mandatory attribution; commercial use needs prior written authorization
  (see [`NOTICE`](../NOTICE) and [docs/legal/license.md](../../../docs/legal/license.md)).
- Tests: `pnpm --filter @osutourney/autoreferee test` (FakeIRC only — no live Bancho/secrets in CI)
- Host bridge E2E: `apps/bancho` vitest with FakeIRC + mock `OsuMatchFetcher` (map_finished → score.apply); also runs via `turbo test`
- Live smoke (`example:smoke` / `bancho:smoke`) is **manual**, never in GitHub Actions
- Mod helpers are a generated internal copy from the sibling `@osutourney/contracts`
  package: `pnpm autoreferee:codegen-helpers`; verify with `pnpm autoreferee:check-helpers`.
- AI conventions: [AGENTS.md](../../../AGENTS.md) and
  [docs/ai/](../../../docs/ai/README.md) — do not add package-local rules.
- Keep monorepo `docs/operations/bancho.md` + package `docs/` in sync with behavior changes.
