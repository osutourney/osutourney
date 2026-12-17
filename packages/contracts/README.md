# `@osutourney/contracts`

Shared Zod schemas and pure helpers (Bancho copy templates, draft/rules facts,
branding color pickers, mod score helpers, etc.). Types are `z.infer` — do not
hand-duplicate DTOs in apps.

## Run alone

```bash
pnpm --filter @osutourney/contracts test
pnpm --filter @osutourney/contracts lint
```

## Notes

- Autoreferee keeps a **generated** copy of score helpers —
  `pnpm autoreferee:codegen-helpers` / `pnpm autoreferee:check-helpers`.
- Consumed by API, web, referee, bancho, and feature packages.

License: `LicenseRef-Osutourney-Community-1.0`.
