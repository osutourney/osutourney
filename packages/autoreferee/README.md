# `@osutourney/autoreferee`

osu! Bancho multiplayer auto-referee **engine** (custom IRC, no BanchoJS): lobby
commands + `MatchReferee` FSM. The **host** process is [`apps/bancho`](../../apps/bancho/README.md).

**Version:** `0.1.0` (0.x). **1.0.0** after live Bancho smoke —
[`CHANGELOG.md`](./CHANGELOG.md), [autoreferee-release.md](../../docs/operations/autoreferee-release.md).

Copyright © Lehenna S.A.S. de C.V. — **OsuTourney Community License 1.0**
(`LicenseRef-Osutourney-Community-1.0`). Attribution mandatory; commercial use
needs prior written authorization ([`NOTICE`](./NOTICE), [`LICENSE`](./LICENSE),
[docs/legal/license.md](../../docs/legal/license.md)).

> **Internal package** in this monorepo (`workspace:*`). No separate public repo.

## Requirements

- Repo root `pnpm install`
- For live smoke: IRC + `OSU_CLIENT_*` (see package docs / host env)

## Run alone

```bash
pnpm --filter @osutourney/autoreferee build
pnpm --filter @osutourney/autoreferee test
pnpm --filter @osutourney/autoreferee example:smoke
pnpm autoreferee:codegen-helpers   # regenerate score helpers from rules
pnpm autoreferee:check-helpers
```

Consumer: `apps/bancho`.

## Install (npm, when published)

```bash
pnpm add @osutourney/autoreferee
```

## Quick API

```ts
import { createBanchoIrcClient, createMatchReferee, classicDraftPreset } from '@osutourney/autoreferee';

const irc = await createBanchoIrcClient({ fake: true });
const match = createMatchReferee(irc, {
  lobbyName: 'DEMO: (A) vs (B)',
  rules: { ...classicDraftPreset(), format: 'team_match', playersPerSide: 2 },
  teams: {
    red: { name: 'A', players: [{ osuId: '1', username: 'p1' }] },
    blue: { name: 'B', players: [{ osuId: '2', username: 'p2' }] },
  },
});
match.on('lobby_created', (e) => console.log(e.url));
await match.start();
```

## Standalone smoke

```bash
cd packages/autoreferee/examples/local-smoke
cp config.example.json config.json
pnpm start
```

## Docs

- Package: `packages/autoreferee/docs/`
- Host: `docs/operations/bancho.md`
- Versioning & smoke gate: `docs/operations/autoreferee-release.md`
- Mod helpers: `pnpm autoreferee:codegen-helpers` generates an internal copy from the sibling `@osutourney/rules` and `@osutourney/contracts` packages; CI verifies it with `pnpm autoreferee:check-helpers`.
- AI conventions: [AGENTS.md](../../AGENTS.md) and [docs/ai/](../../docs/ai/README.md)
