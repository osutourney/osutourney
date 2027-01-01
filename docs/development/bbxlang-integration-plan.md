# Plan: bbxlang integration in OsuTourney

> bbxlang was called BBCodex during planning (repo `A:\bbx`, npm `bbxlang`).

Living work plan. Source of truth for resuming in a new session.
Last updated: 2026-12-21 (after publishing bbxlang 0.2.0).

## Goal

The 24 site views (23 edition views + the tournament `home`) become
`.bbx` templates editable from the dashboard, server rendered with
[bbxlang](https://lehenna.github.io/bbxlang/es/) (repo `A:\bbx`, npm package
`bbxlang`). Miliastry (allied editor) consumes only **data and contracts**
(never HTML) with read-only `otc_` client tokens and renders with its own
engine.

Decisions already made (do not reopen):

- No React version: each view starts as a default `.bbx` template with everything
  the static one does today, including interaction. A single render path.
- Server rendering (RSC); the browser receives HTML + `bbxlang/runtime` (<2 KB).
  The editor renders on the client (live preview).
- Rich catalog **in bbxlang**, zero OsuTourney-specific components. If a
  template is missing something, it is added to bbxlang as a generic component.
- Global client tokens for public data, restrictable to a list of
  tournaments, created only from `/ops` by owner or operations; limit 180/min.
- Rate limit in Redis (fixed window with Lua), shared between replicas.
- URL pagination + SSR; the context carries the `href`s already built.

## Status (2026-12-21)

`bbxlang@0.2.0` is published (npm and crate), but **without** A-deps (`deps()`) or
A-catalog: it only brings the language, the tree, the theme, the host classes and the
user components. Without the catalog, the 24 default views in `.bbx` cannot
reach parity with the React ones, so an **incremental integration** was decided
(user's decision):

Done in OsuTourney (step 0, brings forward parts of D and F):

- `apps/web` depends on `bbxlang@^0.2.0` (`serverExternalPackages`).
- `features/site-pages/bbx-view.tsx` (RSC, `bbxlang/render`) +
  `bbx-runtime.tsx` (island with `hydrate`, no actions) +
  `bbx-theme.css` (`--bbx-*` → tokens). `SiteView` and `/pages/:slug` use it.
- Editor: preview with the full `bbxlang` loaded on demand and
  `lint` diagnostics (`actions: []`).
- Removed `@osutourney/bbcode`; no migration: bbxlang is a superset of classic
  BBCode and `site_pages.bbcode` still stores the source (the `format`
  column is no longer needed).
- The fallback to the React views is **temporarily kept**: the "no fallback"
  decision is postponed until the catalog exists (bbxlang 0.3.0).

Also done (phases B and C, 2026-12-21):

- **B**: `client_tokens` table (migration `0021_client_tokens.sql`), use cases and
  guard in `@osutourney/identity` (`client-token-auth.ts`, `client-tokens.ts`),
  allow-list `/site` + `/bbx`, per-tournament scope in `ApiKeyScopeGuard`,
  `allowed_origins`, `/ops/client-tokens` (API + page). Rate limit in Redis
  (`apps/api/src/rate-limit.ts`) shared between replicas, fail-open.
- **C**: contract `packages/contracts/src/bbx-context.ts` (zod/v4 → JSON Schema),
  builder `apps/api/src/modules/edition/build-bbx-context.ts` over
  `buildSiteBundle` (the plan placed it in `features/edition`, but
  `buildSiteBundle` lives in the API and composes several features), endpoints
  `/bbx/manifest`, `/bbx/editions/:id/context|schema|theme`,
  `/bbx/tournaments/:id/context`. Redis cache under the counter
  `ot:edition-gen:{id}` that `@osutourney/realtime` increments on each realtime
  fan-out of the edition; Express ETag/304. Doc for Miliastry:
  [bbx-context.md](../architecture/bbx-context.md).
- Moved to `contracts` (`edition-modules.ts`): edition modules and site
  sections, shared by the web and the context.

Limitations of C (v1) to resolve before E:

- ~~`pending` views in the manifest~~ (resolved with 0.3.0).
- No `t` block in the context: the API does not translate, it gives `labelKey`. The web render
  (D) will add `t` with the catalog; for Miliastry, `GET /bbx/messages?lng=`.
- ~~`data_roots`~~: discarded (see deviations below).

Done with `bbxlang@0.3.0` (D, E and F at once, user's decision, 2026-12-21):

- **Full context**: sources `standings`, `brackets` (+ `bracket`, `groups`),
  `stats`, `registration`, `highlights`; `match.games`/`rundown`, `teamMatches`,
  `staffGroups`, search `?q=`, `pageHref`, extended `me` (team, screening) and
  `?preview=1` for staff. There are no `pending` views anymore.
- **E**: `packages/site-templates` with the 23 edition views + the tournament `home`
  (the `ot-*` library was removed later: today the sheets use only official tags mapped to `@osutourney/ui`); `generate.mjs` generator (`--check` in `build`) and tests
  (`check`, roots, paths against the JSON Schema, actions, `t.*` keys).
- **D**: `BbxEditionPage` (RSC; personal views and previews in the browser),
  `t` from the site catalog, `labelKey` → `label`, relative links,
  actions (`BBX_SITE_ACTIONS` in contracts + `bbx-actions.ts`) and refresh through
  realtime. **No fallback**: the portal's React components were deleted.
- **F**: editor with all the views (default / draft / published), publish,
  save draft, restore default, preview with the real context at
  375/768/1280, diagnostics with actions + library + data and a reference panel.

Visual parity (2026-12-22): the default templates used bbxlang's generic catalog and
did not look like the React views. The 24 were rewritten with the same BEM classes
(their style sheets were restored) and the context gained the missing data; they were
compared side by side with the previous version. Known differences: the map preview
is an audio player (not a button), the filters and the statistics round are
applied with a button, and the registration options have no icon or description.

Templates in the database (2026-12-22, user's decision): the default templates are shared
rows of `site_templates`; each edition stores its own sheet only if it customizes the view.
The `.bbx` files remain as initial content; the generator (`generated.ts`) was removed.

`bbxlang@0.7.0` (2026-12-25): the site moves from injecting HTML to `renderView` + `BbxView`. The player, the
fields and the filter bar are React components inside the sheet; the portals, the
regular expressions over the HTML and `useSoftNavigation` were deleted. See
[site-pages-bbcode.md](../architecture/site-pages-bbcode.md).

Deviations from the plan:

- **No `data_roots`** and no `source`/`format` migration: the server always requests the
  view's full context (cached), and `deps()` is used in the editor and tests.
- Final actions: `auth.login`, `auth.linkDiscord`, `registration.*`, `team.*`,
  `screening.*`. Search, filters and selectors are links or GET forms
  (they work without JS), so there is no `nav.go`/`list.search`. Availability and
  team scheduling stay in React (`my-team/availability|scheduling`).
- The editor uses the kit's `Textarea` (no highlighting or inline autocomplete);
  the reference of components, actions and data goes in a separate panel.
- Preview in a fixed-width container, not in an `iframe`.

The `t` texts for external editors (Miliastry) come from
`GET /bbx/messages?lng=es|en` (`sheetMessages` from `@osutourney/i18n`, the same one the web uses).

## State of bbxlang before 0.2.0 (historical)

Done in this round:

| Piece | Status |
| --- | --- |
| View tree (`renderTree`, `TREE_VERSION = 1`), shared prop resolution, HTML and text built from the tree | Done |
| Compiled plan (precomputed static HTML + holes): 35 µs vs 32 µs for 0.1.0 | Done |
| Scoped theme: `theme/tokens.json` → `bbxlang.css`, `:where()`, `data-bbx-scheme`, `classes` option, `slots` in the catalog | Done |
| User components: `[component]`, `[prop]`, `[slot]`, libraries (`components`), `Template.components()`, BBX301–304 | Done |
| Web docs (en/es): Theme and classes, Custom components; `docs/theme.md`, `docs/user-components.md`, `docs/tree.md` | Done |

Missing (now for 0.3.0) (blocks parts of the integration, see column):

| Piece | Blocks |
| --- | --- |
| **A-deps** `deps(source)`: `values` (normalized paths, `teams[].name`), `roots`, `actions` (name, type, form fields). Also in `Template`, `check`/`lint`, wasm and npm. Follows user component props. `{{first}}`/`{{last}}` variables in `[each]`. | C3 (`data_roots`), F (editor requests only new roots) |
| **A-catalog** generic components (list in the appendix), first those that unblock views: `pagination`, `avatar`/`user`/`flag`, `media-card`, `matchup`, `scoreboard`, `bracket`, `standings`, `datagrid`, `time`, `chart`, `modal`, `steps`, `copy`. Each one with slots verified by `tests/slots.rs` and an entry in the `tests/plan.rs` differential. | E (default templates) |
| **A-docs** one page per group and per large component, with a gallery of variants, a prop table generated from the catalog, slots/variables and "open in playground"; drift-free CI check. | Publishing 0.2.0 |
| **A-spec** normative `docs/spec.md` + conformance suite `tests/conformance/` published on npm (source + data → expected tree/HTML). | Miliastry |
| Publish `bbxlang@0.3.0` (npm) and crate. | D, E, F |

Known pending items, outside 0.3.0: named slots (`[slot name=…]`),
props of type `action`, per-platform `targets`, `ir.schema.json`, native
renderers (see the roadmap in `A:\bbx`).

## Phases in OsuTourney

Order and dependencies:

```
A-deps ──────────────┐
A-catalog ───────────┼─► publish bbxlang 0.2.0 ─► D + E (a single change) ─► F
A-docs / A-spec ─────┘
B (tokens + Redis) ─► C (/bbx context) ──────────► D + E
```

B and C **do not depend** on bbxlang: they can start now, in parallel with A-deps and
the catalog.

### B. Client tokens + rate limit in Redis

1. Schema `packages/database/src/schema/identity.ts`: `client_tokens` (`id`,
   `name`, `token_hash`, `prefix_hint`, `tournament_ids jsonb null`,
   `allowed_origins jsonb null`, `created_by` FK users, `last_used_at`,
   `expires_at`, `revoked`, timestamps). `pnpm db:generate` →
   `0021_client_tokens.sql`.
2. `packages/features/identity`: `client-token-auth.ts` (`otc_` prefix, hash,
   `resolveClientTokenAuth` → `{ kind: 'client', tokenId, tournamentIds }`),
   `create-client-token.ts`, `revoke-client-token.ts` (AuditLog
   `identity.client-token.*`), port in `domain/`, Drizzle repo in
   `infrastructure/`.
3. `packages/contracts/src/client-tokens.ts`: Zod DTOs.
4. API: `GET/POST/DELETE /ops/client-tokens` in `platform.controller.ts` with
   `@PlatformAdminOnly('owner','operations')`; the secret is shown once.
   Guard with **allow-list** `/site/*` and `/bbx/*` (GET and search POST), per-tournament
   scope reusing `ApiKeyScopeGuard`/`EditionResolverService`, never
   drafts. CORS by `allowed_origins` if defined.
5. Rate limit: move the limiter out of `apps/api/src/main.ts`
   (`rateLimitIdentity`) into `apps/api/src/rate-limit.ts`. Redis with
   `createRedisConnection` (`@osutourney/queue`), Lua script `INCR` +
   `PEXPIRE`, key `ot:rl:<tier>:<hash>:<window>`, `RateLimit-*` and
   `Retry-After` headers. Fail-open with log `security.rate_limit.redis_down`. Tiers:
   auth 30, anon 60, apikey 60, client 180, jwt 300. `resolveRateTier` pure and
   tested with a mocked Redis.
6. Web `/[lng]/ops/client-tokens` (page + `features/ops/client-tokens-client.tsx`):
   list, create (name, tournaments, expiration), revoke, copy the secret
   once. UI kit, i18n es/en, entry in the ops nav.
7. Docs: `docs/ai/08-security-audit.md`, `docs/ai/05-operations.md`.

### C. `/bbx` data context

1. `packages/contracts/src/bbx-context.ts`: manifest by `viewKey` (sources and
   params), Zod per source with **already formatted values** (`startsAtLabel`,
   `href`, `avatarUrl`, `flagUrl`, `isLive`, `scoreLabel`, `modsLabel`…),
   common blocks (`tournament`, `edition`, `divisions`, `nav`, `lng`, `t`,
   `pagination`), `contextVersion: 1`.
2. `packages/features/edition/src/application/build-bbx-context.ts` over
   `buildSiteBundle` and the existing use cases; pagination with `respondList`.
3. `apps/api/src/modules/edition/bbx.controller.ts`:
   - `GET /bbx/manifest`: views, params, root → source, action catalog
     (expected value, whether it requires a session), supported bbxlang version.
   - `GET /bbx/editions/:id/context?view&page&lng&roots=` and
     `GET /bbx/tournaments/:id/context?view=home`: Redis cache per (edition,
     source, page) invalidated by the existing DomainEvents, `ETag`.
   - `GET /bbx/editions/:id/schema?view`: JSON Schema (from Zod) + example.
   - `GET /bbx/editions/:id/theme`: branding tokens + public CSS URL.
   - `me` block only with a user session (never with a client token), without a shared
     cache.
   - When saving a page: `check()` + `deps()` and store `data_roots` in
     `site_pages` (requires A-deps; until then, request the sources of the
     view's manifest).
4. Docs for Miliastry in `docs/` (contracts, versioning, `curl` examples).

### D + E. SSR render and default templates (a single change, no fallback)

1. Done with 0.2.0 (see Status); when 0.3.0 is out, bump the dependency.
2. `features/site-pages/bbx-view.tsx` (RSC): `compile` cached by
   `page.id + updatedAt` with `classes` (map to the BEM of `@osutourney/ui`) →
   `render(context)`; `bbx-runtime.tsx` (client island) with `hydrate`.
3. `features/site-pages/bbx-actions.ts`: literal registry (`nav.go`,
   `list.search`, `list.filter`, `edition.register`, `team.create`,
   `team.join`, `team.leave`, `screening.appeal`, `availability.save`…),
   validated server-side by the existing endpoints; exported for
   `compile({ actions })`.
4. Theme: `features/site-pages/bbx-theme.css` maps `--bbx-*` →
   `@osutourney/tokens`; edition/tournament branding as variables on the
   container; `data-bbx-scheme` follows the site theme.
5. `packages/site-templates` (`src/edition/<view>.bbx`, `src/tournament/home.bbx`,
   index typed by `viewKey`, repo license): the 24 views with functional
   parity. Per view: snapshot with a fixture context and a `deps() ⊆ manifest` test.
6. `SiteView`: published page → default template → bbxlang render.
   Delete the portal's React components and remove `@osutourney/bbcode`.
   Migration `site_pages.bbcode` → `source` + `format` (`bbcode` | `bbx`).
7. Docs: `docs/ai/04-web-ui-i18n.md`, `docs/architecture/inventory.md`.

### F. Playground-style editor (replaces `site-pages-editor.tsx`)

View browser, code with highlighting and live diagnostics (`lint` with
`actions` + `data`), autocomplete of components (`components()` +
`Template.components()`) and paths (`/schema`), context JSON panel with
entity selector, preview in an iframe with 375/768/1280 presets, actions as
stubs, draft/publish/restore default, 64 KB counter.

## What the user does (commits and publishing)

1. **Now, in `A:\bbx`**: commit the work done (see suggested messages
   below). Do not publish yet: 0.2.0 goes out when A-deps and the catalog are ready.
2. **When A-deps + catalog + docs are finished**: bump the version to `0.2.0` in
   `Cargo.toml` and `npm/package.json`, move `Unreleased` in the CHANGELOG, publish
   npm (`npm publish` in `npm/`) and crate (`cargo publish`).
3. In OsuTourney, each phase on its branch/PR with `type(scope): subject`.

Suggested commits in `A:\bbx` (in this order):

```
feat(tree): add the view tree and build html and text from it
perf(render): precompile static html in compiled templates
feat(theme): scoped theme tokens, classes option and catalog slots
feat(components): user components with props, slot and libraries
docs: theme, user components and tree pages
```

## Recommended next step

Two fronts in parallel:

- `A:\bbx`: **A-deps** (small, unblocks C3 and F), then the catalog in view
  order.
- OsuTourney: **Phase B** (client tokens + Redis), which does not depend on bbxlang.

## Appendix: planned catalog (A-catalog)

| Group | Components |
| --- | --- |
| Layout | `section`, `hero`, `banner`, `split`, `stack`, `container`, `sticky`, `spacer`, `aspect` |
| Navigation | `nav`/`nav-item`, `breadcrumb`, `menu`/`dropdown`, `toc`, `anchor`, `pagination`, `segmented` |
| Identity | `avatar`, `avatar-group`, `user`, `flag`, `icon`, `logo` |
| Content | `media-card`, `list-item`/`media`, `dl`/`kv`, `chip`, `chip-group`, `tag`, `empty-state`, `callout` |
| Data | `table` (sortable, filter, columns from `data`), `datagrid`, `leaderboard`, `standings` |
| Competition | `bracket`, `matchup`, `scoreboard`, `group-grid`, `roster`, `schedule` |
| Metrics | `stat`, `stat-group`, `progress`, `meter`, `ring`, `chart` (SVG without JS), `sparkline`, `heatmap` |
| Time | `time`, `countdown`, `timeline`/`event`, `calendar` |
| Overlays | `modal`, `drawer`, `tooltip`, `popover`, `accordion`, `toggle`/`switch`, `steps`/`step` |
| Forms | extended `field` (multi-select, combobox, slider), `fieldset`, `form` states |
| Media | `gallery`/`carousel`, `embed` (provider allow-list), `video` with poster |
| Utilities | `copy`, `qr`, `status`, `skeleton`, `divider` with text, `badge` with count |

Coverage: brackets → `bracket`; matches → `matchup` + `scoreboard` + `time`;
mappools → `media-card` + `chip` + `dl` + `copy`; teams → `media-card` +
`roster` + `user`; standings/groups → `standings`/`group-grid`; stats →
`chart` + `leaderboard` + `datagrid`; schedule → `schedule`/`calendar`;
register/my_team/screening → `steps` + `form` + `modal`.

## Verification per phase

- bbxlang: `cargo test --all-features`, `cargo test --no-default-features`,
  clippy on the 4 CI targets, `npm test`, `web/` build,
  `node scripts/gen-theme.mjs --check`.
- B: Vitest tests of auth/scope/allow-list/tier; `curl` with `otc_` to `/bbx`
  (200), to `/dashboard` (403), burst >180/min (429 + `Retry-After`); two
  API processes share the counter; Redis down → passes and logs.
- C: context snapshots per view, ETag/304, invalidation by event.
- D+E: render snapshot per view, view without JS (pagination by links) and
  with actions, dark mode and branding.
- Always: `pnpm i18n:check`, `pnpm grep:no-tailwind`,
  `pnpm exec turbo run build lint test typecheck`.
