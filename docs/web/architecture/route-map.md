# Web route map

Where each view lives after the wireframe redesign. Routes use the numeric
`id` of every entity (`/dashboard/:guild_id/tournaments/:tournament_id/editions/:edition_id/...`).
Shells and page chrome are described in [ui-shells.md](ui-shells.md).

## Dashboard (staff, `force-dynamic`)

| Context | Route | View |
|---------|-------|------|
| Community | `/dashboard` | Guild picker (cards + Add bot) with the shared list filters (search by name) |
| Community | `/dashboard/:guild_id/tournaments` | Tournaments list: simple cards (cover, large icon, name, edition count) |
| Community | `/dashboard/:guild_id/billing` | Donations: premium state, validity bar, history, Create |
| Community | `/dashboard/:guild_id/tickets`, `/tickets/:ticket_id` | Tickets list, detail and Create |
| Tournament | `.../tournaments/:tournament_id` | Redirects to Editions |
| Tournament | `.../branding` | Tournament branding: assets, colors, typography, shape and a live preview ([theme-branding.md](theme-branding.md)) |
| Tournament | `.../editions` | Editions list (URL filters: team size, country, time zone, game mode, rank); full edition cards (same component as the public directory): tall banner, large round icon, tournament name, "edition · dates" line, plain-text facts (mode, team size, rank range), staff avatar stack (most important role first, up to 12, "+N" for the rest) and a bottom bar with the current round or status plus Details |

### Edition surfaces

The sidebar, the route gate and the tests read one table:
`features/dashboard/edition-surfaces.ts`. Each role only sees the surfaces it uses; a role with
none gets a welcome screen. API guards stay the authority.

| Surface | Route segment | Unlocked by | Notes |
|---------|---------------|-------------|-------|
| Matches | `matches`, `matches/lobbies/:lobby_id` | competition capabilities | Matches / Lobbies tabs, lobby detail |
| Bracket | `bracket` | competition capabilities | |
| Groups | `groups` | competition capabilities | |
| Stats | `stats` | competition or mappool capabilities | Score stats per slot (`GET editions/:id/score-stats`) |
| Rounds | `rounds`, `rounds/:round_id` | competition capabilities | Round detail holds settings, Free Mod rules, match rules |
| Divisions | `divisions` | roster capabilities, module `multiDivision` | Create/edit divisions (their rounds are created automatically), table with player/team counts; Preview / Auto-assign / Finalize during `assignment`. `divisions/[division_id]` holds lifecycle, members, Unassigned pool and Assign selected |
| Teams | `teams`, `teams/:team_id` | roster capabilities | Row menu has **Assign division** |
| Players | `players` | roster capabilities | Row menu has **Assign division** |
| Mappools | `mappools`, `mappools/:mappool_id` | mappool capabilities | Edit actions gated by `useEditionCan`; the beatmap form credits a pooler (active staff with the `mappooler` role) and the pool lists the distinct poolers of its maps |
| Mappools | `mappools/:mappool_id/maps/:osu_beatmap_id` | pool viewers (`viewHiddenMappools`) | Sheet of one map (osu!, download, osu!direct, `!mp`, average stars), tabs for replays and comments (`?tab=`), previous / next map |
| Screenings | `screenings` | `manageScreenings`, module `screenings` | Sheet with the appeal thread, reply, accept / deny appeal (accepting approves the player), "allow appeal" on reject |
| Eligibility | `eligibility` | roster capabilities, module `screenings` | `?division=` deep link |
| Scheduling | `scheduling` | `modifyLobbies`, module `schedule` | |
| Staff | `staff`, `staff/:staff_id` | host only | |
| Discord | `discord` | host only | Sidebar link |
| Audit | `audit` | host only | Edition-level only; there is no guild audit |
| Settings | `settings` | `customizePortal` | Six tabs (General, Schedule, Rules, Colors, IRC, Advanced), one component each under `features/settings/`; designers only see Colors. Edition status is a `Select` in the topbar. Stream URLs live on each match, not on the edition. Advanced switches exactly four modules: Statistics (`stats`), Screenings, Divisions (`multiDivision`) and Planner (`schedule`); they freeze when the edition leaves draft |

The edition index (`.../editions/:edition_id`) renders nothing: the layout
redirects to the first allowed surface. Assignment, Structure and Ladder are no
longer routes.

The block-based portal editor no longer
exists: `…/pages` (edition and tournament scopes) is a minimal bbxlang code + preview (with lint)
editor (see `docs/architecture/site-pages-bbcode.md`).

## Public site

| Route | View |
|-------|------|
| `/tournaments` | Directory with URL filters (team size, country, time zone, game mode, rank) |
| `/tournaments/:tournament_id` | Tournament hub and editions |
| `/tournaments/:tournament_id/editions/:edition_id/...` | Portal: schedule, matches, standings, stats, my team; mappool pages show each pool's poolers and each map's pooler and per-slot map counts |
| `/tournaments/:tournament_id` (Home) | Below the sheet: average rating, one chip per played edition with its reviews, and the wall (`features/community/feedback-sections.tsx`). `/community` redirects here |
| `.../editions/:edition_id` (Home), `.../mappools/:mappool_id` | Reviews of the edition (while played or over) and of the published pool |
| `/tournaments/:tournament_id/editions/:edition_id/rounds` | Public rounds: dates, format, linked published Mappool and mod slot counts (`slotPrefixOf`) |
| `/tournaments/:tournament_id/editions/:edition_id/register` | Registration hub: free agent / individual player, team (icon+banner+members), staff application (signed-in) |
| `/tournaments/:tournament_id/editions/:edition_id/draft` | Captain draft room (`?draft=`): anyone watches, the captain on turn picks. Staff run it from `teams/draft` in the dashboard |
| `/tournaments/:tournament_id/editions/:edition_id/stats` | Overview / Teams / Players / MVPs / Maps / Picks / H2H; round selector lists only `visible` rounds (`?round=`, `?tab=mvp`); private rounds show a Private chip for hosts |
| `/tournaments/:tournament_id/editions/:edition_id/screening` | The signed-in player's screening result, appeal thread and appeal form with evidence files ([screening-appeals.md](../../architecture/screening-appeals.md)) |
| `/commands` | Bot commands as an accordion, filters Role and Category |
| `/my-teams` | Teams the user plays on (`GET /dashboard/my-teams`) and independent team workspaces, with URL filters (search, kind, game mode, team size, rank); one pager over both, teams first; "New workspace" opens a dialog. Team cards link to the edition `my-team` redirect |
| `/my-tourneys` | Tournaments where the user is staff or player |
| `/settings` | Account, Preferences (theme and time zone persisted), API keys |
| `/sheets` | Redirects to `/my-teams` (there is no separate Team sheets list) |
| `/sheets/:sheet_id` | A workspace: Scores, Availability and Settings (reached from My teams). Rounds and maps come from the edition; an independent sheet names its own rounds and adds maps by osu! link or ID |

## Account settings

- Preferences persist through `PATCH /auth/me/preferences`: time zone in
  `users.timezone`, theme in `users.profile.preferences.theme`.
  `PreferencesSync` applies the saved values once per session; `localStorage`
  is only a cache (it prevents a theme flash).
- API keys are stored hashed, so the secret is shown once when it is created or
  regenerated (`POST /auth/api-keys/:id/regenerate` creates the replacement
  first, then revokes the old key).
