# `@osutourney/contracts`

What crosses processes: Zod schemas, the shapes stored in JSON columns and their
readers, branding and paste templates. Types are `z.infer` — do not hand-duplicate
DTOs in apps. Domain logic over these shapes is in [`rules`](../rules).

## Run alone

```bash
pnpm --filter @osutourney/contracts test
pnpm --filter @osutourney/contracts lint
```

## Other languages

`schema/` holds the contracts as plain files: `openapi.json` (typed read
endpoints with their views, and every write route of the API with the body it
accepts and what it answers) and `messages.schema.json` (queue jobs, Bancho commands, realtime
envelope). Add a read or a message in `src/published-contracts.ts`; writes are
read from the controllers of `apps/api`, and their responses from the types of
the handlers (so the command builds what the API depends on). Then run `pnpm contracts:generate`;
`pnpm contracts:check` fails in CI when the files are stale.

## Notes

- Autoreferee keeps a **generated** copy of the score helpers of `rules` —
  `pnpm autoreferee:codegen-helpers` / `pnpm autoreferee:check-helpers`.
- Consumed by API, web, referee, bancho, and feature packages.

License: `LicenseRef-Osutourney-Community-1.0`.
