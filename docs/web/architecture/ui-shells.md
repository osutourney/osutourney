# Web UI shells & design system

OsuTourney web UI: BEM + `@base-ui/react` + Tabler icons. Shared look lives in packages; app shells and domain widgets live in `apps/web`. Portal personalization uses **typed blocks** (not TipTap / free HTML CMS).

**Chrome is ported from osutourney-manager** — same sidebar patterns (`AppSidebar` / `GuildSwitcher` / `NavUser`), marketing `SitePageShell`, and product shells for sheets and workspaces. Do not reinvent layout chrome; extend the shells under `apps/web/src/components/shells/`.

## Packages

| Package | Role |
|---------|------|
| `@osutourney/tokens` | CSS variables (`--sidebar-*`, z-index, color) |
| `@osutourney/ui` | Primitives: Button, Select, Slider, Sidebar*, Sheet, DropdownMenu, Card, Avatar, … + kit |
| `@bbxlang/html`, `@bbxlang/react` (npm) | Sheet renderer for site pages (server render + tiny runtime) |
| `apps/web` | Next App Router, shells, domain cards (`TournamentSummaryCard`, `EntitySelect`) |

## Shells (`apps/web/src/components/shells/`)

| Shell | File | Where | Behavior |
|-------|------|--------|----------|
| `SiteShell` | `site-shell.tsx` | `[lng]/layout` | Public navbar/footer (marketing **SitePageShell**). Brand mark is `/brand/logo-mark.svg` plus the OsuTourney wordmark. **Hidden** on `/dashboard/[tournament_id]…`, `/ops`, `/sheets`, and `/tournaments/[id]…` — **not** on `/dashboard` index (the tournament list keeps site chrome) |
| `DashboardShell` | `dashboard-shell.tsx` | `dashboard/layout` when `tournament_id` present | `SidebarProvider` + collapsible `Sidebar` + inset. **Two contexts**, each with its own nav built in `dashboard-nav.ts`: **tournament** (entity header; Editions / Branding / Pages, License, plus Tickets when a Discord server is linked), **edition** (entity header with tournament + edition; surfaces filtered by `visibleEditionSurfaces(access, modules)` and narrowed to the desk of the chosen role (`lib/role-desks.ts`, switcher when the user has more than one)). Topbar = global breadcrumb (Tournaments › Tournament › Edition) + `EditionStatusSelect` (edition context) + tutorial. **`NavUser`** in footer. On `/portal/editor` routes it renders chrome-less (`dash-shell--portal-editor`) so the block editor owns the viewport |
| `TournamentHubShell` | `tournament-hub-shell.tsx` | public `tournaments/[tournament_id]/layout` | Manager tournament portal: **brand** → tournament context → editions nav; footer **Powered by** + session (`ShellSidebarAccount` / `NavUser` or Discord login). Solid canvas by default (no arena glass inset). On `/editions/…` routes it stays mounted as a chrome-less wrapper (`tournament-hub--embedded`, `display: contents`) so the portal's sidebar is the only one |
| `PortalShell` | `portal-shell.tsx` | public `tournaments/.../editions/[edition_id]/layout` | Manager edition portal: **brand** → edition context → **one unified sidebar**: an **Editions** group (siblings of the tournament, fed by the layout's `GET /site/editions?tournamentId=` query via the `editions` prop) above the **This edition** modules (Overview, Schedule, Rounds, Standings, Brackets, Groups, Teams, Players, Staff, Mappools, Stats, Free agents, Lobbies, Matches, My team/screening); footer **Powered by** + session (same as hub). Solid canvas by default (no arena glass inset); branding can opt into glass. Rounds and Standings are always enabled (no module flag) |
| `OpsShell` | `ops-shell.tsx` | `ops/layout` | Platform ops sidebar (`NavUser`, ops routes) |
| `SectionShell` | `section-shell.tsx` | `sheets/*` | Lightweight bar for the team workspace views (the list lives in My teams) |
| `WorkspaceAppShell` | `workspace-app-shell.tsx` | `sheets/[sheet_id]` | Sidebar for a team workspace: scores / availability / settings |
| Shared chrome | `nav-user.tsx`, `shell-powered-by.tsx`, `shell-sidebar-account.tsx` | dashboard / ops / workspace / hub / portal | Account menu, Powered-by line (manager port) |
| Styles | `shell.css`, `landing.css`, `site-marketing-landing.css` | shells + landing | BEM layout rules for shell chrome, the home page and the primitives Pricing and Referee share |

## Public edition home

Page navigation lives only in `PortalShell`'s sidebar (no duplicate pill toolbar / page
header chrome on the home page). The edition home, like every edition view, is a bbxlang sheet
(the shared `tournament:home` template unless staff publish their own): banner, dates, live
matches, upcoming and recent results, overview counts and the MVPs of the latest round.

Stats visibility: rounds are `private` (default) or `public`
(`settings.statsVisibility`; legacy `hidden` / `staff` normalize to `private`). The public
stats page (`stats.bbx`) lists only public rounds, for everyone (staff review private rounds in
the dashboard); a private round selected by `?round=` shows the "round unavailable" notice
MVP ranking per round: average score, then
accuracy, then maps played, then player id. Stored accuracy is percent × 10,000; read it
with `storedAccuracyPercent` (`rules/mod-score.ts`), which also understands older rows.

Registration (`…/editions/:edition_id/register`): Two player paths — **free agent**
(or one-click player when `teamSize = 1`, which auto-creates a solo team from the
osu! profile) and **register team** (name, members; the captain uploads icon and banner from
**My team**; only when
`teamFormationMode = players` and `teamSize > 1`). Staff apply stays secondary.
Calls `POST /user/editions/:id/register`, `POST /user/editions/:id/teams` and
`POST /user/editions/:id/staff/apply`; needs a signed-in user.

## Page chrome (outside `shells/`)

| Component | File | Where |
|-----------|------|--------|
| `EditionPageChrome` | `components/edition-page-chrome.tsx` | dashboard edition feature pages (+ lobby detail; portal editor uses its own fullscreen chrome) |
| `OpsPageChrome` | `components/ops-page-chrome.tsx` | `/ops/*` entity pages |

Both use breadcrumb + `PageHeader` from `@osutourney/ui`. In the dashboard the **topbar breadcrumb is the global context**; `EditionPageChrome` only adds an **in-section** crumb (`Section › Detail`) on detail pages.

## Dashboard access model (staff roles)

- `GET /user/editions/:id/capabilities` returns the caller's `StaffAccess` (`@osutourney/contracts`); guild admins of the host guild get full host access.
- `lib/dashboard-surfaces.ts` is the single table of edition surfaces (segment, capabilities that unlock it, optional edition module). The sidebar, the route gate and the tests all read it.
- `dashboard/.../[edition_id]/layout.tsx` is the gate: loading, "not staff" (403), retry and "no permission" for a surface the role does not use. The edition root is the hosts' overview (`EditionOverview`); other roles go to the first surface of their desk, and a role with none sees a welcome screen. The API guards stay the authority.
- Views not in the table (legacy or secondary) are host-only until replaced.
- Lists keep filters in the URL (`useUrlFilters`) and render them with `ListFilters` / `FilterSelect` / `ListCount`.
- Long lists request a server page and render `ListPagination` (range, numbered pages, previous/next, go-to-page, page size 10/20/50). Page and page size stay in the query string (`page`, or `wpage` / `tpage` / `epage` / `upage` / `mpage` when a screen has more than one list); a filter change starts again on page 1. Pickers and working sheets can still omit `page` and receive the full array.

## Domain cards

- `TournamentSummaryCard` — public directory, dashboard tournament list, ops tournaments
- `EditionSummaryCard` — dashboard tournament hub editions tab, public tournament hub, My teams

## Product surfaces (v1)

| Surface | Notes |
|---------|--------|
| Shells / cards / page chrome | Dashboard, ops, public site |
| Dashboard lists | `dashboard-blocks.css` + `EntityThumb` / `OsuUserChip` on roster/mappool/competition tables |
| Ops lists + filters | Dedicated pages (no generic list stub); denser `ops-page-dense` |
| Landing / pricing / referee | The home page (`features/site/landing-view.tsx`, `landing.css`) follows the miliastry.com rhythm with our own accents: large left headline, one primary action, a window with a real screen that stands up on scroll, a band of outlined tournament words, the spreadsheet problem, alternating text and screens, the Autoreferee room with `!panic`, roles, prices and a closing call. A bracket beside the headline draws itself (`landing-bracket.tsx`), sections reveal on scroll and Pricing adds a short FAQ. Copy speaks to organizers and players, not developers. Motion stops under `prefers-reduced-motion`. Screens live in `public/marketing/shots/{lng}-{theme}-{name}.webp` (1600×1000, fictional data); retake them when those views change. `public/marketing/og.png` is the default share image. Pricing and Referee stay on `site-billing-pricing` / `site-marketing-referee`. |
| Portal modules | Public teams/players/staff/mappools/schedule/groups/my-team + match detail; bbxlang sheets mapped to `@osutourney/ui`; site APIs under `/site/editions/:id/*` |
| Sheets | `WorkspaceAppShell` + `WorkspaceRoundsPanel` (round tabs) + `WorkspaceScoresGrid` (comfort/vote/mark; a table, or one card per map below 768 px) |
| Portal editor | Theme CSS vars + module-aware nav; `?preview=1` drafts; typed-block editor (pages, media picker, division embeds, Look & nav) |
| Welcome tutorial | DashboardShell dialog (`osutourney.welcomeTutorial.v2`); `DomainHint` on complex hubs |
| Site extras | `/my-tourneys`, `/users/:osuId`, `/commands`, `/docs` |
| Guild home | Redirects to the tournaments list (no overview charts, no guild audit) |
| Screenings | Sheet inspect + approve/reject/revert |
| Ops request detail | `GET /ops/requests/:id` |

Use `DomainHint` on edition / competition / guild hubs plus the welcome tutorial (reopen via topbar) for Tournament → Edition → Division → portal / Discord / roster / competition.

## Package boundaries

- Primitives/CSS → `packages/ui` (no `next/link`, no fetch)
- Nav/API widgets → `apps/web`
- Domain stays Edition / Division; site content = static views + BBCode pages

---

AI conventions: [AGENTS.md](../../../AGENTS.md) · [docs/ai](../../../docs/ai/README.md).
