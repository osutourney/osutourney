# Portal blocks

Edition personalization lives in `editions.portal` (jsonb) as typed blocks only.
Tournament hubs use the same document shape under `tournaments.settings.portal`.
There is no free-form HTML CMS or theme-pack HTTP.

**Public navigation:** the edition site sidebar is a single ordered list from `portal.pages` (respecting `published` and module flags). System pages link to canonical module routes (`/staff`, `/schedule`, …); other pages use `/pages/{slug}`. Staff edit defaults and custom pages in one flat list — not separate “default vs custom” groups.

## Shape

```ts
portal: {
  theme?: Record<string, unknown>   // global colors/typography (sanitized)
  pages: PortalPage[]               // ordered site pages
  components?: PortalComponent[]    // reusable masters + variants (per document)
  // asset urls may also live here: icon, cover, banner, favicon
}

PortalPage = {
  id, slug, title, published, order,
  seoTitle?, seoDescription?, seoKeywords?,   // optional public SEO overrides
  kind: "custom" | "system",
  systemKey?: EditionSystemKey | "home", // required when kind === "system"
  blocks: PortalBlock[]             // visual order = DnD order (tree roots)
}

PortalBlock = {
  id,
  type: PortalBlockType,
  name?: string,                    // editor-only label (Layers / chrome)
  style: PortalBlockStyle,          // shared CSS-like props
  styleByBreakpoint?: { tablet?, mobile? },  // partial style overlays
  styleStates?: { hover?, focus? },          // partial style overlays
  props: …,                         // content for that type only
  children?: PortalBlock[]          // only type === "box"
}

PortalComponent = {
  id, name, description?,
  master: PortalBlock,
  variants: Array<{ id, name, master: PortalBlock }>
}
```

## Shared `style` (all types)

Spacing: `margin`, `padding` (`{ top, right, bottom, left }`), `marginAll`, `paddingAll`  
Size: `width`, `height`, `maxWidth`, `minHeight`  
Layout: `align`, `justify`  
Typography: `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `lineHeight`, `letterSpacing`, `textAlign`, `color`  
Box: `backgroundColor`, `backgroundImage` (http(s)), `borderRadius`, `borderWidth`, `borderColor`, `opacity`  
Effects: `boxShadow` preset `none` | `sm` | `md` | `lg`  
Position: `position` (`relative` | `absolute` | `sticky`), `top` / `right` / `bottom` / `left`, `overflow`, `zIndex`

No arbitrary CSS strings. Empty style fields inherit from `portal.theme` / edition colors on the FE.
Editor measure fields use number + unit (`px` | `rem` | `%` | `em` | `auto`) plus presets.

## Rich text (markdown-lite)

`heading.text`, `text.text`, and `hero.subtitle` store a **safe Discord/WhatsApp-like subset**:
`**bold**`, `*italic*`, `__underline__`, `~~strike~~`, `` `code` ``, `[label](https://…)`.
Rendered via React nodes in `@osutourney/portal` (`PortalRichText`) — no user HTML / TipTap.

## Nesting

`box` and `collection` may own `children`. Shared layout props:

- `layout`: `stack` | `row` | `grid`
- `gap`, `columns` (1–4 for grid), `wrap`, `alignItems`, `justifyContent`

Limits: depth 6, 100 children/box|collection, 200 nodes/page, 500/portal, 50 pages.

## Data collections (mini-CMS)

Organizers bind **curated sources** (not raw APIs / WebSockets):

| Source (Phase A) | Typical fields |
|------------------|----------------|
| `rounds` | `label`, `startsAt`, `endsAt`, `status`, `href` |
| `matches` / `matches_live` | `label`, `homeName`, `awayName`, `homeScore`, `awayScore`, `status`, `when`, `href`, logos |
| `teams` | `label`, `logoUrl`, `href`, `division_id` |
| `staff` / `referees` | `label`, `role`, `avatarUrl`, `href` |
| `lobbies` | `label`, `status`, `scheduledAt`, `round_id`, `href` |

Blocks:

- **`collection`** — `props.source` + filters (`limit`, `division_id`, `filter`, `sort`, `live`, `emptyText`) + **item template** in `children`. Runtime repeats the template per row inside an item scope.
- **`field`** — `props.path` + `variant` (`text` | `image` | `avatar` | `chip` | `datetime` | `link` | `score`) reads the current item.
- Merge tokens `{{path}}` in `heading` / `text` / `button.label` resolve only inside a collection scope.
- `image.srcField` binds `src` from the item.
- **`form` / `input` / `action`** — editable interactive chrome. `form.action` / `action.action` use curated ids (`register_*`, `schedule_propose`, `schedule_peer_accept`, `lobby_join`, `navigate`). The host app wires `PortalDataBag.runAction`.
- **`bracket`** — styleable shell that mounts the brackets island (same viewer as `module_brackets`).

Live: `source: matches_live` or `live: true` uses edition-room invalidate+refetch (guest-readable) with soft polling fallback. Staff never configure Socket events.

## Block types (content `props`)

| type | props |
|------|--------|
| `box` | layout props above + `children` |
| `collection` | `source`, filters, layout props + item-template `children` |
| `field` | `path`, `variant`, `fallback?`, `hrefPath?` |
| `form` | layout props + `action?`, `submitLabel?`, `children` |
| `input` | `name`, `label`, `inputType` (`text` \| `datetime` \| `select` \| `hidden` \| `textarea`), `required?`, `options?` |
| `action` | `label`, `action`, `variant`, `payloadFromItem?`, `url?` |
| `hero` | `title`, `subtitle`, `imageUrl`, `variant` (`banner` \| `panel`), `useBrandBanner`, `ctaLabel`, `ctaUrl` |
| `heading` | `text`, `level` (1–3) |
| `text` | `text` (markdown-lite; HTML stripped) |
| `image` | `src`, `alt`, `objectFit` (`cover` \| `contain`), `loading`, `decoding`, `fetchPriority?` |
| `video` | `provider` (`youtube` \| `vimeo` \| `file`), `src`, `poster?`, `title?`, playback flags, `lazy`, `aspectRatio` |
| `button` | `label`, `url`, `variant` |
| `bracket` | `division_id?`, `bracket_id?`, `emptyText?` |
| `spacer` | none (use `style.height`) |
| `divider` | `thickness?` |
| `instance` | `componentId`, `variantId?` — resolves against `portal.components` |
| `embed_*` / `module_*` | as before (prefer content/interactive blocks on new seeds; keep modules for heavy islands like my-team / screening) |

## Components

Staff can save a selected block as a **component** (master) with optional **variants** in the
current portal document (tournament or edition). Instances reference `componentId` /
`variantId`. **Detach** (inspector or context menu) clones the resolved master into a
normal editable block in place. Cross-scope reuse is copy-into-document, not live sync.

## Responsive & states

- Canvas breakpoint switcher: desktop / tablet / mobile merges `style` ← `styleByBreakpoint`.
- Public render always uses the desktop base style and emits scoped `@media (max-width: 768|480)`
  overlays from `styleByBreakpoint` (plus `:hover` / `:focus-within` from `styleStates`).
- `styleStates.hover` / `focus` emit scoped CSS from the same style subset (no free selectors).
- **Edit master** opens the component/variant tree in the canvas; **Copy to edition** clones a
  tournament component into the edition document library (no live sync).

## System pages

Edition seeds include `home`, `rules`, `about` plus one system page per public module
(`schedule`, `teams`, `register`, …). System pages cannot be deleted or re-keyed;
staff still edit their block tree, title and publish flag.

Public routes resolve the matching `systemKey` and render `PortalPageRenderer` with a
`renderModule` registry that mounts the existing site clients. Missing module elements
fall back to the previous hard-coded view.

## Defaults

Empty edition portal → seeded **sheet-like** system pages: banner hero, overview + live
modules, editable `collection` templates for schedule/lobbies, register `form` blocks,
`bracket` on brackets, and rules/about copy. Heavy islands remain only where needed
(`module_my_team`, `module_screening`, overview/live/MVP). Empty tournament portal →
`home` with hero, intro text, `module_edition_grid`, and closing copy. Localized via
`dashboard:portal.defaults.*` (`en` + `es`). Legacy `contentPages` / `home` keys are
dropped on normalize. `phase_id` on embeds is migrated to `division_id`.

**Schedule consensus:** `bracket_propose_time` stays `pending` until the opposing captain
calls `POST /user/schedule-requests/:id/peer-accept` (`peer_accepted`), then staff
approve/reject.

**Qualifier lobbies (free core):** `POST /user/editions/:editionId/qualifier-lobbies/:lobbyId/join`
and `…/switch` apply immediately (no staff approval, not donation-gated). Portal `lobby_join`,
My team scheduling, and Discord `schedule.join-lobby` / `schedule.switch-lobby` use these routes.
`qualifier_propose_lobby` and `bracket_propose_time` still go through schedule requests (staff
after peer accept for bracket times).

`mergeDefaultSystemPages` only **adds missing** system keys on normalize — it does
not rewrite existing block trees. To refresh demos to the current starters:

```bash
pnpm --filter @osutourney/edition build
pnpm --filter @osutourney/database build
DATABASE_URL=postgres://... bun scripts/reseed-portal-defaults.ts [--dry-run]
```

`reseedEditionPortalSystemPages` / `reseedTournamentPortalSystemPages` keep theme,
components, custom pages, and per-system title/slug/published/order; they replace
system page **blocks** only.

## HTTP

- Dashboard: `GET/PATCH /dashboard/editions/:id/portal` (Zod `editionPortalSchema`)
- Dashboard: `PATCH /dashboard/editions/:id/theme` (theme only)
- Dashboard: `GET/PATCH /dashboard/tournaments/:id/portal` (`tournaments.settings.portal`)
- Site: `GET /site/editions/:id` → `portal.pages` filtered to `published: true`
- Site: `GET /site/tournaments/:id/portal` → published tournament hub pages
- Draft preview: `?preview=1` uses the **dashboard** edition fetch with staff session
  (public `includeDrafts` is ignored)
- Portal media: `POST /dashboard/editions/:id/media`, `POST /dashboard/tournaments/:id/media`

Contracts: `packages/contracts/src/portal.ts` (re-exported from `@osutourney/contracts`).

## Editor UX (dashboard)

Staff customize lives in `apps/web` → `features/portal-editor` (typed blocks only — **no TipTap / HTML CMS**).

- Full-viewport workspace (no dashboard sidebar): top bar + three columns
- **Top bar:** Back + **page switcher** (searchable list that opens every page, then filters as you type; **Add page** beside it opens a title/slug dialog); Edit/Preview + device breakpoints; Discard/Save. Tournament ↔ edition scope is via dashboard routes (no pink scope toggle).
- **Elements | Layers | Components** (left): block library, page list, recursive layers tree + selection breadcrumb, component library
- **Canvas** (center): nested DnD preview only (full height); desktop/tablet/mobile breakpoints; edit vs page preview
- **Design | Style** (right): with no block selected, **Page & SEO** (title, slug, SEO fields, published); with a block selected, sectioned block inspector; Style tab = portal theme
- **Right-click menus** on library items, canvas blocks, layers, and pages (rename / move / duplicate / delete / add)
- Collapsible inspector and library groups use chevron affordances; block types show icons in library, layers, and chrome
- Single **Save** (full portal PATCH includes theme) + Discard + Preview
- Public `/pages/[slug]` metadata uses `seoTitle` / `seoDescription` / `seoKeywords` when set (`lib/site-seo.ts`)

**Routes:** `/portal` redirects to `/portal/editor`;
`/portal/editor` is the full-screen block editor (also tournament
`/tournaments/:id/portal/editor`). Sidebar entry *Customize* / *Personalizar* opens the editor.

**Theme cascade:** `tournaments.settings.theme` → `editions.portal.theme` →
`divisions.settings.theme`, sanitized with `sanitizeSiteTheme()` from
`@osutourney/contracts`.

Public nav modules are read by `editionModules()` (`apps/web/src/lib/edition-portal-theme.ts`).

Welcome tutorial (Tournament → Edition → Division → Portal) lives in `DashboardShell` (`localStorage` key `osutourney.welcomeTutorial.v1`).
