# Legal & donations (web)

## Legal

- Copy lives in `apps/web/src/features/legal/content.ts` (EN + ES). There is **no** Nest CMS for legal docs.
- Routes: `/terms`, `/privacy`, `/cookies`, `/refunds` — RSC + `generateMetadata`.
- Footer + cookie notice: `SiteShell` / `CookieNotice`.
- Sitemap includes all four legal paths.
- These are user-facing terms; the repository's source-code license is separate: see [docs/legal/license.md](../../legal/license.md).

## Donaciones (web)

Core tournament tools stay free. **Donaciones** is a **$5 USD / 30-day** Paddle
checkout on `/pricing` → `/checkout` that unlocks automation on a selected
Discord guild (Autoreferee concurrency, map packs, auto-schedule, Discord apply).

`/billing` (and dashboard guild billing) show donation status, expiry, and a
renew CTA. Subscribe goes through `POST /user/billing/subscribe`; Paddle
webhooks activate entitlements. Never trust client-supplied donor flags.

---

AI conventions: [AGENTS.md](../../../AGENTS.md) · [docs/ai](../../../docs/ai/README.md).
