# 04 — Web, UI & i18n

Canonical detail lives under [docs/web/](../web/) — start with
[ui-shells.md](../web/architecture/ui-shells.md),
[route-map.md](../web/architecture/route-map.md),
[ux-ssr-feedback.md](../web/architecture/ux-ssr-feedback.md), and
[i18n.md](../web/architecture/i18n.md).

## Visual style

The style follows Miliastry UI; its components are not used yet. Values live in
`packages/tokens/src/tokens.css`; never hard-code a color, radius or duration.

- **Fonts:** Torus, then Nunito, for text; Inter for dense UI; JetBrains Mono for badges and code.
- **Shapes:** pill controls (`--radius-control`), round cards and dialogs (`--radius-xl`), solid
  surfaces with a 1px border. Cards of things use `--radius-card` with generous padding; their
  accent tints the outline and background, never a thick side bar. Light blue leads; light purple is the second accent.
- **Motion:** short and calm: hover tints, press sinks (`--press-depth`), windows and menus enter
  with `ot-pop`, views with `ot-rise`. Animate `transform`, `translate`, `scale` and `opacity`.
- **Controls:** prefer one that explains itself (segmented choice, stepper, switch) over a text
  field or select; show dependent fields only when they apply.

## Interface rules (from miliastry-ui)

- Never a native `<select>`, date, time, color or number control: `Select`, `Segmented`,
  `DateTimeField`, `HexColorField`, `NumberStepper` (`arrows={false}` for scores, ports and ranks).
  Forms use `noValidate`. A password is a `PasswordInput` (reveal button inside the field).
- A plain `title` is enough for a tooltip: `enableFeedback()` shows it styled.
- An action whose icon says it all (edit, delete, copy, open a row, add people, clear filters,
  previous/next) is an `IconButton`: its `aria-label` is also its tooltip. Keep text on the main
  action of a view and wherever the icon would need explaining. `RowMenu` picks the icon by action
  key. On/off is a `Switch`, not a button that says "toggle".
- `data-accent` (`sky`, `violet`, `rose`, `amber`, `teal`) on a container gives its kickers, menu
  markers, stat icons, empty states and row hovers a hue. Edition sections take theirs from
  `dashboard-nav.ts` (compete, people, content, setup); ops is teal. Primary actions stay `--primary`.
- Hover tints (`--hover`), press sinks (`--press-depth`); nothing lifts.
- Ripple, sounds and movable dialogs come with `Button` and `DialogContent`; people turn sounds and
  motion off in `/settings`. Dark is the default theme.

## Design system

- **No Tailwind** (`pnpm grep:no-tailwind`). Use tokens from `@osutourney/tokens`
  and components from `@osutourney/ui` (Base UI + BEM). `cn()` only concatenates
  BEM class names; icons are `@tabler/icons-react`; font is Nunito Sans Variable.
  Scrollbars are themed in `@osutourney/tokens/base.css` via `--scrollbar-*`
  (tied to `--primary` / `--muted` / `--border`, including edition remaps).
- **Theme customization = 14 colors, images and one of the self-hosted fonts** (see
  `docs/web/architecture/theme-branding.md`); shape and density are fixed by the base
  theme. Shared card parts live in `@osutourney/ui`: `IconStat`/`IconStatGroup` (icon + number
  + "?" tooltip), `AvatarStack`, `FactChip(s)`, `CardActionBar` (texts come in as props).
- Prefer kit components (`Stack`, `Panel`, `Heading`, `Text`, `Select`, `Dialog`,
  `Sidebar*`) before one-off CSS. If a primitive is missing, add it to `packages/ui`
  or a shared web wrapper.
- **Never** use a native `<select>`, `<datalist>`, `window.confirm`,
  `window.prompt`, or native `type="date"` / `type="datetime-local"`: they ignore
  the tournament theme. Use `Select`, `EntitySelect`, `Combobox` (themed
  autocomplete that opens the full option list on click and filters only
  after the query changes, `strict` for closed lists such as IANA time zones),
  `DateField` / `DateTimeField` / `Calendar` from `@osutourney/ui` (or the web
  wrappers in `components/datetime-range-field.tsx`), and `useFeedback()`
  dialogs. On/off settings use `Switch`, not a bare checkbox.
- Settings tabs are built from `SettingsCard` / `SettingsGrid` /
  `SettingsActions` / `SettingsSwitchRow` (`features/settings/settings-card.tsx`):
  one component per tab, Save + Clear footer; keep a stable layout for the
  core fields even when a tab grows extra options.
  A closed list never offers a "default" option: the select shows the concrete
  value the engine uses.
- Reuse shells under `apps/web/src/components/shells/` (`SiteShell`,
  `DashboardShell`, `TournamentHubShell`, `PortalShell`, `OpsShell`,
  `WorkspaceAppShell`); domain cards stay in `apps/web`.
- Closed Zod enums (status, role, format, lineupMode, division status, …) must
  render as `Select`, never free-text `Input`. Edition and division status are
  `Select`s with only valid transitions, and moving back, completing or
  archiving asks for `useFeedback().confirm`.
- Route map and per-role visibility: [route-map.md](../web/architecture/route-map.md).
  Edition surfaces come from `lib/dashboard-surfaces.ts` (each staff role only sees
  what it uses); gate individual actions with `useEditionCan`, never by hiding
  alone.
- Control heights come from `--control-h-xs/sm/md/lg` and `--chip-h` in
  `@osutourney/tokens`; buttons, selects, inputs, tabs and chips share them, and
  `control-size.css` aligns toolbar rows that mix sizes. Do not hand-set heights.
- Portaled content (`Dialog`, `Select`, `Popover`, `Sheet`, tooltips) renders inside
  the shell root through `uiPortalContainer()` (registered by `useUiPortalHost`), so
  dialogs inherit the tournament/edition theme. Notices mounted above the shells (cookies, toasts)
  go through `ThemedPortal` for the same reason.
  `Select` lists open beside the trigger. They do not cover the control or shift when
  the current value is first, middle, or last.
- `ListFilters` shows search plus an inline "All filters" accordion, not a drawer.
- Divisions: the index creates/edits divisions and shows player/team counts; the
  player/team picker only exists on a division's detail page.
- Lists keep filters in the URL (`useUrlFilters`) and render `ListFilters`,
  `FilterSelect` and `ListCount`; pages using it on a statically rendered route
  need a `<Suspense>` boundary.
- Long search and list views request one server page (`page`, `limit`, default 20,
  sizes 10/20/50, max 100) and render `ListPagination` (range, numbered pages,
  previous/next, go to page, page size). The page lives in the URL (`page`, or
  `wpage` / `tpage` / `epage` / `upage` when a screen has more than one list).
  Changing a filter returns to the first page (`page` / `wpage` / `tpage` /
  `epage` / `upage` / `mpage`). Callers that omit `page` still receive the
  historical array for pickers, score sheets, and bracket trees.
- Search inputs live inside `ListFilters` (icon inside the field). Dates are never
  rendered raw: use `formatDate` / `formatDateTime` from `lib/format-date.ts`.
  Edition dashboard times use `EditionDateTime` (tournament/edition IANA zone;
  `title` hover shows the viewer's local zone).
- Status chips / readiness badges / settings header chips use theme tokens
  (`--primary`, `--success`, `--warning`, `--destructive`, …), not fixed OKLCH/hex.
  `StatusChip` translates its own status; use `statusText(t, kind, status)` for the
  same text elsewhere (filter options), never the raw value.
- A state or enum value is never a plain `Badge`: its colour is a traffic light from
  `statusToneFor` (`@osutourney/rules/status-tone`) — green done or working, amber waiting,
  blue under way, red failed or refused, grey over or off. A new status goes there and in
  `STATUS_LABELS`. Plain badges are for facts (roles, counts, captain, reserve).
- Texts inside `packages/ui` components (close, search, no results…) come from
  `UiLabelsProvider`; the web mounts it in `components/providers/kit-labels.tsx`.
- Cards: `TournamentSummaryCard.Compact` (featured edition and its pulse) for tournament lists,
  `EditionSummaryCard` (icon, tournament name, edition label, status, facts, dates,
  hosts) for editions. Hosts come from the API (`hosts` on each edition row).
- Any element that applies a theme (shells, previews) must carry `.theme-scope` or
  `.dash-shell` so derived tokens are recomputed there; see
  [theme-branding.md](../web/architecture/theme-branding.md). Platform defaults
  (no custom theme) are denser / glassier via `@osutourney/tokens` on the dashboard;
  public tournament/edition shells stay a solid canvas unless branding opts into
  glass (Shape → atmosphere / card style, or **Arena (dense)**). Seasonal skins (`data-season`)
  change platform background wash, glow, and mount `SeasonAtmosphere` particles (sakura / motes /
  leaves / snow) **only on platform main pages** (home, settings, legal, ops…). UI color stays
  the platform blue; seasons do not retint primary, accent, or rings.
  They stay off on tournament dashboards, public tournament/edition sites, and
  team sheets — see [theme-branding.md](../web/architecture/theme-branding.md).
- Free Mod rules inherit edition > mappool > beatmap (`resolveFmRules` in
  `@osutourney/contracts`); a round's match rules are "Inherit" while the
  override keys are absent from the round settings.
- **Match day / referee sheet / lobby detail:** see
  [07 — Bancho & referee](./07-bancho-autoreferee.md#referee-surfaces-web-sheet-vs-desktop-app).
- **Site navigation:** edition public chrome builds nav from the static sections plus the
  published BBCode custom pages (`editionNavItems` in `lib/site-nav.ts`).
- **Ops lists:** Staff / Players / Teams / Qualifiers / Scheduling follow the
  same density rule — identity + status + **one visible primary CTA** (+ 1–2
  frequent actions). `RowMenu` with ≤2 actions renders those as buttons (theme
  variants / destructive); only larger sets stay in the hamburger. Do not bury
  Approve / Deny / Screen / Open / Invites only in the menu. Scheduling uses
  `ScheduleRequestCard` (Approve/Deny when pending). Staff-facing copy across
  edition surfaces stays tournament language (en+es), not internal jargon.
- **Bracket tree:** `layoutBracketTree` places each node on a vertical slot so
  feeder pairs center on their `next_node_id` target; cards label winner/loser
  destinations (`winnerTo` / `loserTo`) and empty sides show provenance
  (`winnerOf` / `loserOf`). Double-elim losers drop in mirrored order to delay rematches; first-round losers feed `l-0-*` so the
  losers half starts under Ro32 (etc.); regenerate existing brackets after that
  planner change. Upper/lower halves stay split via `splitBracketNodes`.
- User preferences (theme, time zone) are persisted server-side; `localStorage`
  is only a cache.
- **Surfaces over lines (redesign in progress):** hierarchy comes from tone,
  spacing and type, not borders or dividers. Tokens `--surface-1..3` and the
  `.brand-scope` class live in `packages/tokens/src/brand.css`. General views use
  the platform blue; tournament/edition views set `--brand-color` (hex, inline,
  validated with `safeBrandColor`) and every tint derives from it
  (`--brand-surface`, `--brand-ink`, `--brand-glow`). Banners fade fully into the
  surface (no visible edge). Every transition needs a
  `prefers-reduced-motion` fallback. Reference: `TournamentSummaryCard`.
- **Fields:** filled, not boxed. Inputs, selects, checkboxes and switches use a
  foreground veil (`color-mix(... var(--foreground) 7%, transparent)`), no border;
  hover darkens, focus draws a 2px ring in `var(--brand, var(--ring))`, invalid a
  2px `--destructive` ring. `btn--outline` is a tonal fill. Dialogs and sheets are
  lifted surfaces (no outline, blurred overlay, large radius).
- **Compact forms and settings** (same options, less on screen):
  - Explanations go in the "?" (`FieldHint`), never in a paragraph under the label.
    `FormField`'s `description`, `info` and `optionsHelp` all render there; use
    `note` only for one short line that must stay visible (a computed value, a warning).
  - Related controls share a row: `Section` → `PropGrid` (`columns` 2/3/4; 3 and 4
    fit the available width) → `FormField` / `PropField`. Toggles are one line
    (`SettingsSwitchRow` / `PropSwitch`), two per row in a 2-column grid.
  - Each value gets a control of its size: numbers use `NumberStepper` (with `unit`),
    2–4 short options use `Segmented` (icons when they help), multi-select chips
    (mods) use `ChipToggles`, joined values use `ControlGroup`. Long lists stay in
    `EntitySelect` / `Combobox`.
  - Basic blocks are open; advanced ones are `collapsible` and start closed. Inside a
    dialog use `Section flat`; pass `open` / `onOpenChange` to open the block that holds
    a validation error. Dialogs have no inner tabs (see `beatmap-form-dialog.tsx`).
    Danger zones use `tone="danger"` and start closed.
  - One save per screen: a `SaveBar` (`SettingsSaveBar` in web) appears only when the
    draft differs from the stored value (`sameDraft`). No Save / Clear under each card.
  - Flows with several paths (register as player / team / staff) start with
    `OptionCards` (icon, title, one line) and show only the picked path's form, with
    one primary button. Wizard steps are forms submitted from the footer
    (`WIZARD_STEP_FORM_ID`), never a second Save inside the step.
  - Map previews use `AudioPlayer` (`components/audio-player`; one song at a time, volume kept in the
    browser), never `<audio controls>`. Slots and mods use `SlotChip`/`SlotFilter`: the color comes
    from `resolveSlotColor` (NM is green by default).
  - Image uploads use `ImagePicker` (`square` icon / `wide` banner preview), not a raw
    file input. Role lists use `ChipToggles` (`StaffRoleChecklist`).
  - Reference implementation: `features/settings/*-tab.tsx`, `register-client.tsx`.
- **Shells:** no outlines on sidebar, topbar or navbar; the active nav item is a
  tinted pill plus a short accent bar. The edition sidebar is grouped
  (Compete / People / Content / Setup, see `editionNavSections` in
  `dashboard-nav.ts`). `Ctrl/Cmd+K` opens `CommandPalette` (`@osutourney/ui`) in
  `DashboardShell` and `SiteShell`; add destinations as `CommandItem`s, never a
  second search UI.
- **Empty states and overviews:** `EmptyState` is a tonal tile with an icon (default
  inbox) — never a dashed box. The public edition home (`EditionOverviewModule`)
  is the model for overviews: KPI tiles, a dated timeline, one primary action,
  quick links with icons. Import the CSS a component needs from the component
  itself (the home once rendered unstyled because `portal-cards.css` was only
  imported by other routes).
- **Referee desktop** shares the same rules (it imports `@osutourney/ui`): selected /
  active states are inset rings or tints (never `border-color` on a borderless
  box — it renders nothing), team colour stays as the 3px top bar, and connection
  state is a coloured dot pill (`.ref-status-pill`). `pnpm --filter
  @osutourney/referee dev` serves the UI in a browser (Tauri APIs are absent, so
  only gated screens render).
- **Brand legibility:** never paint icons, dots or focus rings with raw `--brand`; use
  `--brand-vivid` (lightness clamped per theme, >=3:1) and `--brand-ink` for text
  (>=4.5:1). Verified on yellow, white, navy, charcoal, pink and cyan in both themes.
- **Brand colour source:** the API resolves it (`resolveEditionBrandColor` in
  `packages/contracts/src/branding.ts`): directory cards get `brand_color`, edition
  rows get `brand.color`. Hex only (`#rrggbb`); non-hex theme colours are ignored so
  cards fall back to the platform blue.
- **Accessibility baseline** (`packages/tokens/src/base.css`): one solid `:focus-visible`
  ring (brand colour inside tournaments), a global `prefers-reduced-motion` reset,
  and a `.skip-link` rendered first in `SiteShell` (`#main-content`, i18n
  `nav.skipToContent`). Interactive targets are at least 24px tall (WCAG 2.2 AA);
  inline links in prose are exempt. Re-run the contrast/target audit snippet in the
  browser console after restyling a surface.

## SSR / UX

- Public pages: RSC `page.tsx` + `generateMetadata` + `serverApi*`; interactive
  islands in `*-client.tsx` with `initialData`. Dashboard/ops may be client-side
  but still need `loading.tsx`.
- Auth/cookie routes use `export const dynamic = "force-dynamic"` (dashboard,
  ops, pricing, settings, sheets, staging-gate, my-tourneys).
- **Prerender safety:** no field access on `undefined` payloads; normalizers
  return `[]` for nullish input; no `window`/`document` outside `useEffect`.
- Feedback: `useNotify()` for query **and** mutation failures, `notify.pending()`
  for in-flight mutations; `useFeedback().confirm({ destructive: true })` for
  destructive actions. Never leave a silent mutation.
- **API-calling buttons:** show `loading` on the Button that started the request
  (use `mutation.isPending` plus `mutation.variables` when several buttons share
  one mutation; a handler that returns its promise gets it automatically). The
  result is always a toast: `notify.success` / `notify.error(error)` (pass the
  caught error, never `String(error)`). Sensitive actions (approve/reject/revert,
  accept/deny appeal, announce, delete, reset) ask `useFeedback().confirm` first.
- Optimistic updates only with cheap rollback; never for money, Bancho, or
  multi-step lobby operations.
- **SEO (public):** use `publicPageMetadata` / `tournamentPageMetadata` /
  `editionPageMetadata` from `lib/site-seo.ts` (canonical + hreflang + OG image +
  favicon `icons`). Portal pages may set `seoTitle` / `seoDescription` /
  `seoKeywords` on the page document. Emit JSON-LD via `components/seo/json-ld.tsx`.
  Edition portal home must SSR-fetch `site-bundle` into the client island. Keep
  sitemap/robots in sync with indexable surfaces. Detail:
  [ux-ssr-feedback.md](../web/architecture/ux-ssr-feedback.md).
- **SEO (private):** noindex `/dashboard`, `/ops`, `/billing`, `/settings`,
  `/my-tourneys`, `/my-teams`, `/checkout`, `/sheets` (metadata + `robots.ts`).
  Never give auth-bound pages a public canonical.

## Realtime

One `RealtimeProvider` in the root layout. Subscribe with `useRealtimeRoom` or
`useEditionRealtime` (exactly one of `edition_id` | `lobby_id` | `room`). Env:
`NEXT_PUBLIC_WS_URL` only. Socket.io itself runs in `apps/ws`, never on `api`.

## Portal and actions

- Public site content = **bbxlang sheets** with the `/bbx` data context: every edition view renders
  `BbxEditionPage` (shared template from `site_templates`, or the sheet staff published
  for that `view_key`). Default templates write the site's BEM classes and must keep the look of the
  static views they replaced; custom pages at `/pages/:slug`. No React portal views, block builder, HTML
  CMS or theme-pack HTTP. Text in templates comes from `{{t.<namespace>.<key>}}` (site catalog) —
  add keys to both locales; `templates.test.ts` fails on a missing one. The site draws `[audio]`, `[field]`
  (lists, date/time/color pickers, numbers and ranges) and `[filters]` (`ListFilters`) with its own
  components (`bbx-components.tsx`). To draw another one, add it there and to `SITE_DRAWS` in `bbx-sheet.ts`. Sheet buttons and forms
  call the site actions of `BBX_SITE_ACTIONS`. Theme customization is limited to colors + images
  (`PATCH .../theme`). Views re-render on edition realtime events. See
  `docs/architecture/site-pages-bbcode.md`.
- Short create/edit/confirm actions use a `Dialog`; dedicated views are only
  for large surfaces (settings, portal editor, Discord setup, lobby detail,
  heavy team/staff detail).

## i18n

Supported locales are **`en`** and **`es`** only; `es` is the default. Every new
or changed key must land in both locales of the same namespace (`common`,
`auth`, `site`, `dashboard`). Run `node packages/i18n/scripts/verify-locales.mjs`
before merge; parity failures block. Full legal prose lives in the web app's
legal content module, not in the locale catalogs. Voice, community glossary
(Host / Referee / Match / Red·Blue / Team sheet, …), and Team sheet naming live in
[docs/web/architecture/i18n.md](../web/architecture/i18n.md). The desktop
referee app (`apps/referee/src/lib/i18n.ts`) uses that **same loanword list**
(Rules, Draft, Scores, Lobby, Mappool, Ban/Pick/Protect, …) — do not translate
those labels to árbitro / partida / reglas / puntajes / Rojo·Azul.

## Tournament language

The language in the tournament settings rules its public pages and dashboard, never the URL; the
URL only decides when the tournament is on "auto". Under `tournaments/[tournament_id]`, use
`useSiteI18n(lng)` on the client and `t((await tournamentLanguage(id, lng)).lng, …)` on the server;
keep `lng` for links.

## Staff messages load separately

`dashboard.json` (~120 KB per language) reaches the browser only where
`@osutourney/i18n/dashboard` is imported: the dashboard, ops and sheets layouts, and the few pages
that reuse their components. Keys public pages use live in `dashboard-shared.json`; both are read
as `t("dashboard:…")`. `messages-coverage.test.ts` walks the imports of every route and fails when
one uses a key it does not load: move the key to the shared file, or import the module there.

## Sidebars

Every shell uses the kit sidebar: `SidebarBack` above the entity, one `SidebarSection` per titled
group (folds, remembers it, reopens for the current page). The current page scrolls into view and
the mobile drawer closes on navigation.

### Sheet editor

One editor for the sheets of a tournament, an edition and `/ops/site-templates`
(`features/site-pages/sheet-workbench.tsx`). It fills the screen left under the page heading: highlighted
code with line numbers and problems (all from `@bbxlang/html/editor`) beside the preview, split by a draggable
separator, or one at a time when narrow. Format is Shift+Alt+F and never rewrites code that does not parse;
Ctrl+S saves without changing whether the sheet is published.

The preview is the route `/[lng]/sheet-preview` in an iframe as wide as the chosen device and scaled to the
pane, so media queries, the edition theme and the portal shell are those of the public site. The editor sends it
the rendered view with `postMessage` (`sheetPreviewMessageSchema` in `@osutourney/contracts/site-pages`);
links and actions do nothing there.

The public edition menu is the `sidebar` view of the sheets (`site-templates/src/edition/sidebar.bbx`,
editable per tournament): `[menu label=…]` is a section and `[menu-item href color icon]` a link.
`color` takes an accent name (sky, violet, rose, amber, teal) or any CSS colour.

## Cards of things

Teams, players, rounds, mappools, staff and the Discord server use `EntityCard` (`@osutourney/ui`):
accent, identity, labelled stats with an icon each, chips and actions. Add data as a `stat` or a
chip rather than a new card. Matches say where they stand with `matchPhase`
(`@osutourney/rules/match-phase`): live, soon, overdue, upcoming, pending, finished or cancelled —
in the dashboard and, as `phaseLabel` / `phaseColor`, in the sheets. In sheets, `color=` on a card,
matchup, stat or item is its accent.

- **Tournament cards** add `TournamentPulse` (live matches, matches played, next match, signups,
  rounds, countries); the directory API gives `matches_finished`, `matches_live`, `next_match_at`,
  `rounds` and `rounds_completed`.
- **Bracket and match cards** show the match phase. The dashboard tree reads score and time from the
  match of each node; the public context gives `phase*` on bracket nodes, and `totals` and the
  title, stars, cover and margin of each game on the match page (only for published pools).

## Optional and advanced features

- Organizer pages and settings cards say whether they are required, optional or advanced:
  `apps/web/src/lib/feature-level.ts` (and `setup-step-level.ts` for the wizard) is the source,
  `LevelTag` shows it, and `SettingsCard` takes a `level` prop. New surfaces declare theirs.
- Prefill what can be guessed (edition name, registration dates, `suggested-schedule.ts`) so a
  beginner can accept the defaults and continue.
- Rank filters use `RankRangeFilter`; the accepted text lives in `@osutourney/rules/rank-filter`.

## UI copy

Written for players and organizers, never in system or developer language (no "payload",
"endpoint", "null", "schema", "job"). Natural and direct.

- Never "Acc": "Accuracy" in `en`, "Precisión" in `es`.
- Kept in English in `es`: PP, BPM, AR, OD, CS, HP, SR, FC, Combo, Miss, Mod/Mods, HD, HR,
  DT, EZ, FL, NM, FM, TB, Bracket, Mappool, Seed, Lobby, Referee, Host, Co-host, Tryouts,
  Screening, Replayer, Playtester. A tournament term with no natural equivalent stays in English.
- Placeholders (`{count}`, `{{player}}`) stay as they are; buttons and labels keep their length.
