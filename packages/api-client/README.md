# `@osutourney/api-client`

Browser/desktop HTTP client: auth helpers, authed fetch, and Socket.io realtime
factory used by `apps/web` and `apps/referee`.

## Run alone

```bash
pnpm --filter @osutourney/api-client test
pnpm --filter @osutourney/api-client lint
```

## Notes

- Cookie / Bearer flows differ between web (cookies) and referee (desktop JWT).
- Realtime: [docs/web/architecture/realtime.md](../../docs/web/architecture/realtime.md).

License: `LicenseRef-Osutourney-Community-1.0`.
