# Site pages (BBCode)

The public tournament/edition site has **no visual builder**. Two things make it up:

1. **Static views** — React modules for every standard view (home, schedule, rounds,
   standings, brackets, groups, teams, players, staff, mappools, stats, lobbies, free agents,
   register, screening, my team and the detail views). They use only the base theme.
2. **BBCode pages** — text sheets stored in `site_pages`, rendered by `@osutourney/bbcode`.

The old block-based portal (`packages/portal`, `features/portal-editor`, `editions.portal.pages`)
was removed. `editions.portal` / `tournaments.settings.portal` survive only as a legacy holder of
the saved `theme` until the theme moves to `settings.theme`.

## Page model

`site_pages` (`packages/database/src/schema/edition.ts`, contract `packages/contracts/src/site-pages.ts`):

| Field | Meaning |
| --- | --- |
| `tournament_id`, `edition_id` | `edition_id` NULL = tournament hub page |
| `view_key` | Set → the sheet **overrides that static view** when it is published and has `bbcode`. NULL → free custom page at `/pages/:slug` |
| `slug`, `title`, `published`, `position` | Routing, nav title, visibility, order |
| `bbcode` | Source, max 64 KB. `NULL` on a view page = keep rendering the static view |
| `seo_*` | Optional metadata |
| `source`, `external_ref` | `local` or `external`; hook for syncing sheets from an external editor |

View keys: `editionViewKeySchema` (+ tournament `home`). Rendering a static view goes through
`SiteView` (`apps/web/src/features/site-pages/site-view.tsx`): published sheet → `BBCodeView`,
otherwise the static module. Custom pages feed the edition nav (`lib/site-nav.ts`).

## API

- Dashboard (`CustomizePortal` capability): `GET|PUT /dashboard/{editions|tournaments}/:id/pages`,
  `PATCH …/pages/order`, `DELETE …/pages/:slug`.
- Public (published only): `GET /site/{editions|tournaments}/:id/pages[/:slug]`.
- Use cases live in `packages/features/edition` (`application/site-pages.ts`); one slug is unique per scope.

## BBCode renderer

`packages/bbcode`: `parse(source) → AST`, `renderToReact(ast, registry)`, extensible tag registry
(`defineTag` / `createRegistry`). Core tags: `b i u s color size center quote code spoiler list/*
url img table tr td th h1–h3 hr`. Security: http/https only for `url`/`img`, validated color/size,
no raw HTML/CSS/JS, size/depth/node limits. Interactive tags (forms, buttons, modals) are meant to be
added later as registered tags.

## Editor and future integration

The dashboard has a deliberately minimal code + preview editor (`features/site-pages`). It is
temporary: page authoring is planned to move to an external BBCode editor (Miliastry), where each
edition would be a project with one sheet per view, synced through `source = 'external'` +
`external_ref`. Nothing of that integration exists yet.

## Data migration

`scripts/migrate-portal-to-site-pages.ts` (idempotent, `--dry-run`, writes a JSON backup) converts the
custom pages of the old portal to BBCode (lossy: only heading/text/image/video/button/divider survive)
and reduces the saved theme to the 14 colors + images, writing it to `settings.theme`. System pages
are not migrated (static views replace them). The `portal` column is dropped by a later migration.
