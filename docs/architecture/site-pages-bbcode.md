# Site pages (bbxlang sheets)

The public tournament/edition site has **no visual builder**: every page is a **bbxlang sheet**
(BBCode superset) rendered with the `/bbx` data context ([bbx-context.md](bbx-context.md)).

1. **Default templates** — `@osutourney/site-templates` ships one `.bbx` sheet per view (the 23
   edition views of `editionViewKeySchema` + the tournament `home`) and the `ot-*` component
   library they share (`src/components.bbx`). There are no React modules for these views anymore.
2. **Staff sheets** — text stored in `site_pages`: a published sheet with a `view_key` replaces the
   default template of that view; without `view_key` it is a custom page at `/pages/:slug`.

The old block-based portal (`packages/portal`, `features/portal-editor`, `editions.portal.pages`)
was removed. `editions.portal` / `tournaments.settings.portal` survive only as a legacy holder of
the saved `theme` until the theme moves to `settings.theme`.

## Page model

`site_pages` (`packages/database/src/schema/edition.ts`, contract `packages/contracts/src/site-pages.ts`):

| Field | Meaning |
| --- | --- |
| `tournament_id`, `edition_id` | `edition_id` NULL = tournament hub page |
| `view_key` | Set → the sheet **replaces the default template of that view** when it is published and has `bbcode`. NULL → free custom page at `/pages/:slug` |
| `slug`, `title`, `published`, `position` | Routing, nav title, visibility, order |
| `bbcode` | Source, max 64 KB. `NULL` on a view page = keep rendering the default template |
| `seo_*` | Optional metadata |
| `source`, `external_ref` | `local` or `external`; hook for syncing sheets from an external editor |

View keys: `editionViewKeySchema` (+ tournament `home`). Every edition route renders
`BbxEditionPage` (`apps/web/src/features/site-pages/bbx-edition-page.tsx`): published sheet,
else the default template. Custom pages feed the edition nav (`lib/site-nav.ts`). Routes that are
not views stay React: `my-team/availability`, `my-team/scheduling`, `stats/players`, `stats/teams`.

## API

- Dashboard (`CustomizePortal` capability): `GET|PUT /dashboard/{editions|tournaments}/:id/pages`,
  `PATCH …/pages/order`, `DELETE …/pages/:slug`.
- Public (published only): `GET /site/{editions|tournaments}/:id/pages[/:slug]`.
- Use cases live in `packages/features/edition` (`application/site-pages.ts`); one slug is unique per scope.

## Renderer: bbxlang

Sheets are rendered with [bbxlang](https://lehenna.github.io/bbxlang/es/) (npm `bbxlang`,
`^0.3.0`, `BBX_SUPPORTED_BBXLANG`). bbxlang is a superset of classic BBCode, so sheets written
for the old `@osutourney/bbcode` package render unchanged.

- **Data**: the view's context from `GET /bbx/editions/:id/context` (query from
  `bbxContextQuery`: `view`, `lng` and only the parameters the view takes — `page`, `id`,
  `bracket`, `round`, `a`, `b`, `q`), plus `t`: the public site catalog of the locale
  (`edition`, `common`, `screening`, `ladderBoard`, `auth`, `nav`, `status`, `tournaments`,
  English where a key is missing). Every `label: null` next to a `labelKey` is filled with its
  text (`resolveLabels`), so sheets read `{{item.label}}`.
- **Where it renders** (`bbx-edition-page.tsx`): public views on the **server** (RSC,
  `render` from `bbxlang/render`, context fetched without cookies). Personal views (`register`,
  `screening`, `my_team`: `manifest.personal`) and staff previews (`?preview=1`, or a draft
  edition whose public context 404s) render in the **browser** (`BbxClientView`), which sends the
  session cookie to the API so the context carries `me`.
- **Links**: the context has absolute links; `localizeHrefs` turns links to the site into paths
  (they work on any host and drop bbxlang's `rel="nofollow"`, meant for outside links).
- **Client island** (`bbx-runtime.tsx`): injects the HTML and calls `hydrate` from
  `bbxlang/runtime` (tabs, modals, copy, localized `[time]`, actions). Action errors show as a toast.
  With the view's `realtime` prefixes (`BBX_EDITION_VIEWS`) it listens to `edition:{id}` and renders
  again (server views: `router.refresh()`; browser views: refetch), debounced.
- **Actions** (`bbx-actions.ts`, catalog `BBX_SITE_ACTIONS` in contracts, also in `/bbx/manifest`):
  `auth.login`, `auth.linkDiscord`, `registration.player`, `registration.team` (form `name`,
  `members`), `registration.staff` (checkboxes `role_<value>`), `team.sheet`, `team.icon`,
  `team.banner` (file picker), `screening.appeal` (form `message`) and `screening.attach` (button
  in the appeal form: picks files, then sends the message with them). Search boxes, the head-to-head
  picker and bracket/round pickers are plain links or GET forms, so they need no bbx runtime (the page itself does need JavaScript, see bbx-context.md).
- **Theme** (`bbx-theme.css`): `bbxlang/bbxlang.css` plus a `.bbx-view` container that points
  `--bbx-*` at `@osutourney/tokens`, so sheets follow the site's light/dark theme.
- **Dependencies of a sheet** are computed with `deps()` when needed (editor, tests) instead of a
  stored `data_roots` column: the server always fetches the view's whole context, which is cached.

## Default templates (`packages/site-templates`)

- `src/edition/<view>.bbx`, `src/tournament/home.bbx`, `src/components.bbx` (`ot-header`,
  `ot-empty`, `ot-link`, `ot-search`, `ot-pagination`, `ot-match`, `ot-matches`, `ot-team-card`,
  `ot-player`, `ot-roster`, `ot-staff`, `ot-beatmap`, `ot-bracket`, `ot-group-table`,
  `ot-bracket-picker`, `ot-sign-in`). Object props are declared `type=any`.
- `pnpm --filter @osutourney/site-templates generate` bundles them into `src/generated.ts`
  (never hand-edit; `build` fails when it is out of date).
- `templates.test.ts` checks every sheet: no `check()` errors with the site actions and the
  library, roots within `bbxContextRoots(view)` + `t`, every path present in the context JSON
  Schema, actions and form fields from `BBX_SITE_ACTIONS`, and every `t.*` key in both catalogs.

## Editor

`features/site-pages/site-pages-editor.tsx` (dashboard, `CustomizePortal`): a list of every view
(status *default* / *draft* / *published*) and of custom pages. A view opens its sheet or the
default template; **Publish** saves it published, **Save as draft** saves it unpublished (the site
keeps the default), **Restore default** deletes the sheet. The code field counts the 64 KB limit.
The preview (`bbx-preview.tsx`) loads the full `bbxlang` build on demand (~0.5 MB, never in the
public site), renders with the **real context of the view** (`?preview=1`, drafts included and
`me` of the editor; an example id for detail views) at 375 / 768 / 1280 px, and shows `lint`
diagnostics against the site actions, the `ot-*` library and that data. Actions are stubs that
only announce what they would do. A reference panel lists the components, the actions and the
context JSON.

## Data migration

`scripts/migrate-portal-to-site-pages.ts` (idempotent, `--dry-run`, writes a JSON backup) converts the
custom pages of the old portal to BBCode (lossy: only heading/text/image/video/button/divider survive)
and reduces the saved theme to the 14 colors + images, writing it to `settings.theme`. System pages
are not migrated (default templates replace them). The `portal` column is dropped by a later migration.
