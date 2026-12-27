# Site pages (bbxlang sheets)

The public tournament/edition site has **no visual builder**: every page is a **bbxlang sheet**
(BBCode superset) rendered with the `/bbx` data context ([bbx-context.md](bbx-context.md)).

1. **Shared templates** — rows of `site_templates`: one sheet per view (`edition:<view>` for the 23
   edition views of `editionViewKeySchema`, `tournament:home`). Edited from `/ops/site-templates` (owner, operations). There are no React
   modules for these views.
2. **Staff sheets** — text stored in `site_pages`: a published sheet with a `view_key` replaces the
   shared template of that view for that edition only; without `view_key` it is a custom page at `/pages/:slug`.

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
else the default template. Custom pages feed the nav of their edition or tournament (`lib/site-nav.ts`) and the sitemap;
those of a tournament are at `/tournaments/:id/pages/:slug`. Routes that are
not views stay React: `my-team/availability`, `my-team/scheduling`, `stats/players`, `stats/teams`.

## API

- Dashboard (`CustomizePortal` capability): `GET|PUT /dashboard/{editions|tournaments}/:id/pages`,
  `PATCH …/pages/order`, `DELETE …/pages/:slug`.
- Public (published only): `GET /site/{editions|tournaments}/:id/pages[/:slug]`.
- Use cases live in `packages/features/edition` (`application/site-pages.ts`); one slug is unique per scope.

## Renderer: bbxlang

Sheets are rendered with [bbxlang](https://lehenna.github.io/bbxlang/es/) (npm `@bbxlang/html` to
render and `@bbxlang/react` to show it, `^0.8.0`, `BBX_SUPPORTED_BBXLANG`). bbxlang is a superset of classic BBCode, so sheets written
for the old `@osutourney/bbcode` package render unchanged.

- **Data**: the view's context from `GET /bbx/editions/:id/context` (query from
  `bbxContextQuery`: `view`, `lng` and only the parameters the view takes — `page`, `id`,
  `bracket`, `round`, `a`, `b`, `q`), plus `t`: the public site catalog of the locale
  (`edition`, `common`, `screening`, `ladderBoard`, `auth`, `nav`, `status`, `tournaments`,
  English where a key is missing). Every `label: null` next to a `labelKey` is filled with its
  text (`resolveLabels`), so sheets read `{{item.label}}`.
- **Where it renders** (`bbx-edition-page.tsx`): public views on the **server** (RSC,
  `renderView` from `@bbxlang/html`, context fetched without cookies). Personal views (`register`,
  `screening`, `my_team`: `manifest.personal`) and staff previews (`?preview=1`, or a draft
  edition whose public context 404s) render in the **browser** (`BbxClientView`), which sends the
  session cookie to the API so the context carries `me`.
- **Links**: the context has absolute links; the `origin` option of bbxlang (`sheetOptions`) writes those to
  the site as paths, so they work on any host. Props of the components drawn by the site get them too.
- **Client island** (`bbx-runtime.tsx`): `BbxView` shows the view (HTML, with React only where something has
  state) inside `BbxActions` (modals, copy, actions, navigation). Action errors show as a toast.
- **Tags are only official ones.** The site declares no bbxlang components and no host tags: as in MDX, it
  maps the official tags to its own React components, so a sheet written for any other site works here and
  the other way round. A tag that is missing is proposed to bbxlang, never added here. Two mechanisms, both in
  `bbx-sheet.ts`:
  - `SITE_DRAWS` (`keep`): `[card]`, `[matchup]`, `[hero]`, `[items]`, `[track]`, `[field]`, `[filters]`…
    are drawn by `bbx-components.tsx`, which only translates props to components of `@osutourney/ui`. A look
    that is missing belongs in the kit. They render on the server too.
  - `SITE_CLASSES` (`classes`): `[button]`, `[badge]`, `[avatar]`, `[copy]`, `[table]` stay HTML of bbxlang
    with the classes of the kit added. Everything else keeps the bbxlang theme with our tokens.
  - `drawSheet` gives the components their `icon` already drawn as SVG: the browser never loads the icon set.
- **Realtime**: with the view's `realtime` prefixes (`BBX_EDITION_VIEWS`) it listens to `edition:{id}` and renders
  again (server views: `router.refresh()`; browser views: refetch), debounced.
- **Actions** (`bbx-actions.ts`, catalog `BBX_SITE_ACTIONS` in contracts, also in `/bbx/manifest`):
  `auth.login`, `auth.linkDiscord`, `registration.player`, `registration.team` (form `name`,
  `members`), `registration.staff` (`roles`, a `checkboxes` field), `team.sheet`, `team.icon`,
  `team.banner` (file picker), `screening.appeal` (form `message`) and `screening.attach` (button
  in the appeal form: picks files, then sends the message with them). Search boxes, the head-to-head
  picker and bracket/round pickers are plain links or GET forms, so they need no bbx runtime (the page itself does need JavaScript, see bbx-context.md).
- **Theme** (`bbx-theme.css`): `@bbxlang/html/bbxlang.css` plus a `.bbx-view` container that points
  `--bbx-*` at `@osutourney/tokens`, so sheets follow the site's light/dark theme.
- **Dependencies of a sheet** are computed with `deps()` when needed (editor, tests) instead of a
  stored `data_roots` column: the server always fetches the view's whole context, which is cached.

## Shared templates (`site_templates`)

- **Reading**: `GET /site/editions/:id/sheets/:view` and `GET /site/tournaments/:id/sheets/home` answer
  `{ source, custom }`: the published sheet of that edition, else the shared one. The web asks on every render without a cache, so a save shows on the next visit on every
  replica. `GET /site/templates/:key` returns one shared template (editor, custom pages).
- **Editing**: `GET|PUT|DELETE /ops/site-templates[/:key]`, audited (`site_template.update|restore`).
- **Factory sheets**: the `.bbx` files of `packages/site-templates` are only the first content of the
  table and what *Restore original* brings back. The API copies them on start (`sync`): missing rows are
  created, rows nobody edited follow the release, and `edited` rows are never overwritten. With
  `NODE_ENV=development` it copies them on every read: save a `.bbx`, reload the page.

### The files (`packages/site-templates`)

- `src/edition/<view>.bbx`, `src/tournament/home.bbx`. Each sheet stands alone.
- **Look**: only official tags, without `class=`, `[style]` or `[component]`. The look comes from the mapping
  above; `bbx-theme.css` holds the spacing between blocks and what the reset of the site takes from the
  HTML of bbxlang.
- **Filters**: the fields of `[filters]`, which the site draws with `ListFilters`
  (`bbx-filter-bar.tsx`). `[field type=search]` is its search box; a `select` with a `placeholder` becomes a
  `FilterSelect` ("all" is the placeholder); any other list, date, number, color or range sits beside them.
  Labels and options come from the sheet. Each change goes to the URL (`router.replace`, keeps the scroll).
  Other field types are sent but not shown. On any other site it is a GET form with a button.
- **Header buttons**: no links to pages the navigation already has. A detail page gets `back=` and
  `back-label=` in its `[page-header]`, to its list.
- A `[tab]` may be inside an `[if]` or `[each]` of its `[tabs]` (see `register.bbx`).
- `templates.test.ts` checks every sheet: no `check()` errors with the site actions, only official tags,
  roots within `bbxContextRoots(view)` + `t`, every path present in the context JSON
  Schema, actions and form fields from `BBX_SITE_ACTIONS`, and every `t.*` key in both catalogs.

## Navigation

`BbxRuntime navigate` turns links and GET forms of the sheet into client navigation
(`onNavigate` of `BbxActions`) and loads a page when the pointer rests on its link; without it every click
reloads the site. Links to other hosts, files, `target` and modified clicks stay with the browser.
The browser keeps visited and hovered pages for 30 s (`staleTimes` in `next.config.ts`).

## Editor

`features/site-pages/site-pages-editor.tsx` (dashboard, `CustomizePortal`): a list of every view
(status *default* / *draft* / *custom*) and of custom pages. A view opens its sheet or the
default template. **Any change that is published makes the view custom**: it is a full copy, and the
default template no longer reaches it until **Restore default** deletes the sheet. There is one copy
of each sheet, so **Save as draft** exists only while the view is not published. Unsaved changes are
kept per sheet while the editor is open. The code field counts the 64 KB limit.
**Insert** (`insert-menu.tsx`, `sheet-snippets.ts`) writes an official bbxlang tag at the cursor or
around the selection. It is simple on purpose: a visual editor is not planned in this repository.
The preview (`bbx-preview.tsx`) loads `@bbxlang/html/editor` on demand (~375 KB gzipped, never in the
public site), renders with the **real context of the view** (`?preview=1`, drafts included and
`me` of the editor; an example id for detail views) at 375 / 768 / 1280 px, and shows `lint`
diagnostics against the site actions, and that data. Actions are stubs that
only announce what they would do. A reference panel lists the components, the actions and the
context JSON.

## Data migration

`scripts/migrate-portal-to-site-pages.ts` (idempotent, `--dry-run`, writes a JSON backup) converts the
custom pages of the old portal to BBCode (lossy: only heading/text/image/video/button/divider survive)
and reduces the saved theme to the 14 colors + images, writing it to `settings.theme`. System pages
are not migrated (default templates replace them). The `portal` column is dropped by a later migration.
