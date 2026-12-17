# `@osutourney/web`

Next.js App Router site: marketing, tournament hubs/portals, staff dashboard,
ops, and the web referee sheet (Bancho **copy-first**, no IRC from the browser).

## Requirements

- Repo root install (`pnpm install`)
- Node 22+ (Next) / pnpm 9+
- Running `api` + `ws` for authenticated flows
- `apps/web/.env.local` with at least:

```env
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_WS_URL=http://localhost:3001
NEXT_PUBLIC_APP_URL=http://localhost:5173
```

## Run alone

```bash
pnpm web:dev
# or
pnpm --filter @osutourney/web dev
```

App: `http://localhost:5173`

```bash
pnpm --filter @osutourney/web build
pnpm --filter @osutourney/web typecheck
pnpm --filter @osutourney/web test
pnpm --filter @osutourney/web lint
```

## Notes

- UI: BEM + `@osutourney/tokens` / `@osutourney/ui` — **no Tailwind**
  (`pnpm grep:no-tailwind`).
- i18n: `en` + `es` always complete (`es` default) — see
  [docs/web/architecture/i18n.md](../../docs/web/architecture/i18n.md).
- Shells and theme cascade:
  [docs/web/architecture/ui-shells.md](../../docs/web/architecture/ui-shells.md),
  [theme-branding.md](../../docs/web/architecture/theme-branding.md).
- Conventions: [docs/ai/04-web-ui-i18n.md](../../docs/ai/04-web-ui-i18n.md).

License: `LicenseRef-Osutourney-Community-1.0` — see repo [LICENSE](../../LICENSE).
