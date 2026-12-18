# 04 — Web, UI & i18n

Canonical detail lives under [docs/web/](../web/) — start with
[ui-shells.md](../web/architecture/ui-shells.md),
[route-map.md](../web/architecture/route-map.md),
[ux-ssr-feedback.md](../web/architecture/ux-ssr-feedback.md), and
[i18n.md](../web/architecture/i18n.md).

## Design system

- **No Tailwind** (`pnpm grep:no-tailwind`). Use tokens from `@osutourney/tokens`
  and components from `@osutourney/ui` (Base UI + BEM). `cn()` only concatenates
  BEM class names; icons are `@tabler/icons-react`; font is Nunito Sans Variable.
  Scrollbars are themed in `@osutourney/tokens/base.css` via `--scrollbar-*`
  (tied to `--primary` / `--muted` / `--border`, including edition remaps).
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
  Edition surfaces come from `lib/edition-surfaces.ts` (each staff role only sees
  what it uses); gate individual actions with `useEditionCan`, never by hiding
  alone.   Reveals stay hidden via `lib/hidden-surfaces.ts` (do not delete them).
  The portal block editor is available (`portalEditor: false`); flip the flag
  only to hide it again during review.
- Control heights come from `--control-h-xs/sm/md/lg` and `--chip-h` in
  `@osutourney/tokens`; buttons, selects, inputs, tabs and chips share them, and
  `control-size.css` aligns toolbar rows that mix sizes. Do not hand-set heights.
- Portaled content (`Dialog`, `Select`, `Popover`, `Sheet`, tooltips) renders inside
  the shell root through `uiPortalContainer()` (registered by `useUiPortalHost`), so
  dialogs inherit the tournament/edition theme.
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
  `title` hover shows the viewer's local zone). Qualifier rounds never appear in
  the Matches tab list — only under Qualifiers as lobbies.
- Status chips / readiness badges / settings header chips use theme tokens
  (`--primary`, `--destructive`, `--accent`, …), not fixed OKLCH/hex.
- Cards: `TournamentSummaryCard.Compact` (name + edition count) for tournament lists,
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
- **Match day UX:** edition Matches use dense `MatchStaffCard`s (**Open** CTA +
  inline staff with clickable `OsuUserChip` avatars). Cards show effective
  Best of via round→edition cascade (`MatchMetaChips`). Bracket nodes and
  round cards also show Bo; rounds Customize under Rounds → [round] to override
  Bo / bans / protects / timers extras per round. Round shortcut chips and
  Discord schedule textarea are not on that page — filter via ListFilters.
  Lobby detail is a **single view** (no tabs): dense ops strip (staff claim /
  assign + autoreferee + Bancho invite; Qualifiers replace addref with **add
  team**), then `RefereeMatchSheet` with a **`Steps` flow** (Setup → Draft →
  Scores → Finish; Draft omitted for qualifier / play_all). Setup shows
  **teams + members** (H2H Red/Blue, or Qualifier `settings.team_ids` with
  add/remove). Web bento is full-width (no IRC column); match reminder lives
  only in the broadcast strip. Draft uses **slot `Select`** plus `DraftPickRundown`
  (map winners from `match-scores`, inline `play` confirm) — not a clickable
  mappool grid. Scores step holds MP import / manual entry; Finish closes and
  advances. Async **series** nodes reuse the same `Steps` labels over
  schedules → shared draft → per-map results → finalize. `RefereeRulesStrip`
  shows match/lobby/timer facts; Freemod as colored SlotChips. Manual draft:
  referee marks the roll winner, then first pick vs first ban/protect when
  needed — no auto-roll UI.   Broadcast / Discord
  copy buttons stay always visible (titles include `#seed`; templates editable
  edition → round → match). Streamers get `!mp addref`, not invite.
  Bancho lobby / chat copy follow Spodai (`{Abbr}: (A) vs (B)`;
  protect/ban/pick prompts). Public match detail uses `PublicMatchRundown` with
  per-pick winners when site `match-scores` exist.   The desktop referee app
  (`apps/referee`) uses the same `Steps` flow in `MatchWorkspace`. The web lobby
  sheet mirrors that **span + bento** (broadcast → rules → Bancho **copy**
  strip; left state; right Steps sheet) — **no IRC**; Bancho actions are
  clipboard copies. Finishing advances the bracket. Bancho: [07 — Bancho](./07-bancho-autoreferee.md).
- **Portal navigation:** edition public chrome builds nav from `portal.pages`
  via `portalNavPages` / `editionPortalPageHref` (`lib/portal-nav.ts`) — one
  ordered list (default + custom), deduped in the shell and sitemap.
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
  (`winnerOf` / `loserOf`). Double-elim first-round losers feed `l-0-*` so the
  losers half starts under Ro32 (etc.); regenerate existing brackets after that
  planner change. Upper/lower halves stay split via `splitBracketNodes`.
- User preferences (theme, time zone) are persisted server-side; `localStorage`
  is only a cache.

## SSR / UX

- Public pages: RSC `page.tsx` + `generateMetadata` + `serverApi*`; interactive
  islands in `*-client.tsx` with `initialData`. Dashboard/ops may be client-side
  but still need `loading.tsx`.
- Auth/cookie routes use `export const dynamic = "force-dynamic"` (dashboard,
  ops, donation info, settings, sheets, staging-gate, my-tourneys).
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
  Edition portal home must SSR-fetch `portal-bundle` into the client island. Keep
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

- Portal SoT is `editions.portal` jsonb with typed blocks (`style` + `props`),
  validated with contracts schemas and `normalizePortal`; render with
  `@osutourney/portal`. PATCH replaces the whole document; theme-only uses
  `PATCH .../theme`. No HTML CMS, TipTap, or theme-pack HTTP.
- Data lists use curated **`collection` + `field`** blocks (sources like
  matches/staff/rounds) via `PortalDataProvider` — not raw APIs/WS for staff.
  Public live uses guest edition-room subscribe + invalidate/refetch (and
  soft polling). See `docs/architecture/portal-blocks.md`.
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
