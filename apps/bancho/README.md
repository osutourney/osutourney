# `@osutourney/bancho`

Bancho **host** process: IRC session broker, lobby workers, score fetch →
`score.apply`, qualifier standings, and `mp_url` bookkeeping.

Match referee **logic** lives in `@osutourney/autoreferee` — this app is the host,
not the FSM library.

## Requirements

- Repo root install (`pnpm install`)
- Bun 1.1+
- Root `.env` (`BANCHO_ROLE`, Redis, Postgres, osu! API credentials as needed)
- Redis leases + affinity; IRC credentials per edition when testing live

## Run alone

```bash
pnpm --filter @osutourney/bancho dev
```

```bash
pnpm --filter @osutourney/bancho build
pnpm --filter @osutourney/bancho test
```

Repo smoke helpers:

```bash
pnpm bancho:smoke
pnpm --filter @osutourney/autoreferee example:smoke
```

## Docs

- [Bancho host](../../docs/operations/bancho.md)
- [Autoreferee release gate](../../docs/operations/autoreferee-release.md)
- [AI topic 07](../../docs/ai/07-bancho-autoreferee.md)
- Engine package: [`packages/autoreferee`](../../packages/autoreferee/README.md)

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
