# UX, SSR, and feedback

Conventions for the Next app (`apps/web`). See [AGENTS.md](../../../AGENTS.md) and [04 — Web, UI & i18n](../../ai/04-web-ui-i18n.md).

## SSR / SEO

| Surface | Pattern |
|---------|---------|
| Public tournament site (`/tournaments/**`) | Server `page.tsx` + `generateMetadata` (`lib/site-seo.ts`) + `server-api`; client island with `initialData` (directory, detail, portal, brackets, stats, free-agents, divisions, portal pages). Edition home SSR-fetches `site-bundle` so embeds/collections appear in the first HTML. |
| Landing / commands / tournaments directory | RSC + `publicPageMetadata` (canonical, hreflang `alternates.languages`, OG/Twitter images) + `JsonLd` (Organization/WebSite, FAQPage, ItemList) |
| Legal / donation info / contributors / reveal present | RSC + metadata; legal copy in `features/legal`; Donaciones checkout on `/checkout` (see `legal-billing.md`) |
| Dashboard / ops / sheets | Client pages OK (session cookies); route `loading.tsx` required for navigations; **`robots: noindex`** via layout metadata |
| Auth-bound site pages (`my-tourneys`, settings, billing, …) | `export const dynamic = "force-dynamic"` where needed; **`robots: noindex`** — never set a public canonical |
| Global | `metadataBase` / sitemap / robots from `NEXT_PUBLIC_APP_URL`; `<html lang>` from middleware `x-osutourney-locale` |

### SEO helpers (`apps/web/src/lib/site-seo.ts`)

- `publicPageMetadata` — marketing/public pages: title, description, OG image (`/marketing/hero.png` by default), optional `icons`/`keywords`, hreflang, canonical. Root layout icons come from `/brand/` (`favicon.svg`, `icon-192.png`, `apple-touch-icon.png`). Organization JSON-LD `logo` is `/brand/icon-512.png`.
- `tournamentPageMetadata` / `editionPageMetadata` — cover/banner from tournament cards / edition brand + favicon/icon as `metadata.icons` + hreflang. Portal `/pages/[slug]` passes optional `seoTitle` / `seoDescription` / `seoKeywords` from the portal page document.
- `fetchSiteBundle` — SSR data for the static edition views (same shape as client React Query).
- JSON-LD builders + `<JsonLd>` (`components/seo/json-ld.tsx`): Organization, WebSite, SportsEvent, BreadcrumbList, ItemList.

### Sitemap / robots

- `app/sitemap.ts`: static marketing paths include `/commands`, `/docs`, `/referee`; paginated tournament search; per edition the same list as its nav (`editionNavItems`: enabled sections + published pages).
- `app/robots.ts`: disallow dashboard/ops/settings/billing/auth-bound paths (locale-prefixed too). Do **not** disallow `/referee` (public docs page).

`serverApiGet` / `serverApiSend` do **not** forward browser cookies — public Nest `/site/*` only. Authenticated data stays on `apiGet` / `apiSend`.

**Prerender safety (Release Docker):** never read `.items` / fields on `undefined` query payloads; normalizers must return `[]` for nullish input. See [04 — Web, UI & i18n](../../ai/04-web-ui-i18n.md).

**Pre-release:** run `pnpm --filter @osutourney/web... build` locally before bumping `@osutourney/web` and merging to `main` (ESLint unused imports fail Docker). See [05 — Operations & delivery](../../ai/05-operations.md).

## Loaders

- Segment `loading.tsx` / Suspense → `RouteLoading` (monochrome brand + spinner; no skeleton bars).
- Auth gate pending → `RequireAuth` uses the same `RouteLoading` compact; signed-out uses a centered brand + Discord CTA.
- Query pending → `LoadingState` (spinner + label). Prefer this over card skeletons for content grids.
- `Skeleton` remains for chrome internals (e.g. sidebar menu placeholders) only.
- Mutations in flight → `notify.pending("…")` (sticky until dismiss) and/or disabled controls.

## Toasts & dialogs

| Need | API |
|------|-----|
| Success / error / info | `useNotify().success\|error\|info` |
| Wait | `const done = notify.pending("…"); …; done()` |
| Confirm delete / irreversible | `useFeedback().confirm({ destructive: true })` |
| Rename / typed input | `useFeedback().prompt({ title, defaultValue })` |

Providers live in root layout: `NotifyProvider` → `FeedbackDialogProvider`.

**Forbidden:** `window.confirm`, `window.prompt`, silent mutations with no toast.

**Dashboard list queries:** when a TanStack `useQuery` fails (`query.isError`), also call `notify.error(String(query.error))` in a `useEffect` while keeping the table `error` prop — users get a toast plus inline `DataTable` feedback.

## Optimistic

Allowed for cheap list edits (rename mappool/row). Pattern: cancel queries → snapshot → `setQueryData` → mutate → restore on error → invalidate on settle. Not for Bancho, donations, or lobby advancement.
