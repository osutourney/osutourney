# bbx context (`/bbx/*`)

Data for [bbxlang](https://lehenna.github.io/bbxlang/es/) sheets. The public site will render
its views from it (plan phases D+E), and partner editors such as Miliastry read it with a
client token and render with their own engine. It carries **data only, never HTML**.

Contract: `packages/contracts/src/bbx-context.ts` (zod/v4, so it publishes JSON Schema).
Builder: `apps/api/src/modules/edition/build-bbx-context.ts` (pure mappers, tested).
Controller: `apps/api/src/modules/edition/bbx.controller.ts`. Plan and status:
[bbxlang-integration-plan.md](../development/bbxlang-integration-plan.md).

## Access

- Anonymous, user session or client token (`otc_…`, see
  [08 — Security](../ai/08-security-audit.md)). Client tokens get 180 requests/min and may be
  limited to a list of tournaments and browser origins. Tokens are created in `/ops/client-tokens`.
- Drafts are never served: the edition must be visible to the public site, otherwise 404.
- Read only: every endpoint is `GET`.

## Endpoints

| Endpoint | Returns |
| --- | --- |
| `GET /bbx/manifest` | `contextVersion`, supported bbxlang range, page size, sources, and per view: `sources`, `paginated`, `entity`, `personal`, `realtime`, `roots`, `params`. `actions`: the site actions (`BBX_SITE_ACTIONS`). |
| `GET /bbx/messages?lng=` | `{ lng, messages }`: the texts of the sheets (`es` default). `messages` is the `t` block of the default templates and resolves every `labelKey`. Cached 5 min. |
| `GET /bbx/editions/:id/context?view=&lng=&page=&id=` | Edition context for `view` (`lng` `es` default: the language of a tournament that chose none, and the locale segment of every `href`; the `lng` of the answer says which language its texts are in, `page` for paginated views, `id` for detail views). |
| `GET /bbx/tournaments/:id/context?view=home&lng=` | Tournament hub: tournament block + public editions. |
| `GET /bbx/editions/:id/schema?view=` | JSON Schema of the edition context, the view's `roots` and a real example. |
| `GET /bbx/editions/:id/theme` | Branding as `--bbx-*` variables, banner/logo and the default bbxlang stylesheet URL. |

```bash
curl -H "X-Client-Token: otc_…" "https://api.example/bbx/manifest"
curl -H "X-Client-Token: otc_…" "https://api.example/bbx/messages?lng=en"
curl -H "X-Client-Token: otc_…" "https://api.example/bbx/editions/12/context?view=matches&lng=en&page=2"
curl -H "X-Client-Token: otc_…" "https://api.example/bbx/editions/12/context?view=team_detail&id=40"
curl -H "X-Client-Token: otc_…" -H 'If-None-Match: W/"…"' "https://api.example/bbx/editions/12/context?view=home"   # 304 when unchanged
```

## Shape

Common blocks on every edition view: `contextVersion` (`1`), `view`, `lng`, `generatedAt`,
`tournament`, `edition`, `divisions`, `nav`; `pagination` on paginated views; `filters` on list
views; `query` (`{ q }`) on views with a search box; `me` only with a user session. Sources by view (`BBX_EDITION_VIEWS`):

| Views | Sources |
| --- | --- |
| `home`, `rules` | `format`: per division `steps` (path of a team, one sentence per line) and `rounds` (dates, best-of, bans, protects, mappool), plus `requirements` and `match` rules |
| `home` | `highlights` (`live`, `upcoming` ×6, `recent` ×6), `stats` (MVPs of the latest round, top 5) |
| `home`, `schedule`, `events` | `events` (published staff events: upcoming first, then past, newest first; each with `kindLabel`, status, times and `links` with icon and color), `upcomingEvents` (×6, all of them on `events`) and `pastEvents`. The `event.follow` button action toggles the visitor's reminder |
| every view with matches | each match has `canRemind` (not finished nor cancelled); the `match.follow` button action toggles the reminder and the site draws its followed state |
| `schedule`, `matches` | `matches` (paginated; `?q=` team or round name, `?status=`, `?round=`, `?division=`), `rounds` |
| `teams` · `players` | that list, paginated (`?q=`, `?division=`; `players` also `?tier=`). Players carry `tier` and `bwsLabel`, `null` when the edition does not use them |
| `lobbies` | `lobbies`, paginated (`?q=` lobby, round or participant, `?status=`, `?round=`, `?division=`) |
| `mappools` | `mappools`, paginated (`?q=` pool, round, map title or artist) |
| `staff`, `about` | `staff` + `staffGroups` (`staff` is paginated, `?q=` name or role; by role, hosts first, `labelKey` `edition.staffRoles.<role>`) |
| `rounds` | `rounds`, paginated (`?status=`, `?division=`; with `bestOfLabel` and linked `mappool`), `mappools` |
| `free_agents` | `players` without a team, paginated, `?q=`, `?division=`, `?tier=` |
| `match_detail` | `match` + `games` (maps played, home side first) + `rundown` (protects, bans, picks) |
| `team_detail` | `team` (+ `players`) and `teamMatches` (paginated) |
| `player_detail` | `player`, or `null`, and the matches of their team (`matchGroups`, paginated) |
| `mappool_detail` | `mappool`, or `null` (`mappool.beatmaps` is paginated) |
| `standings` | `standings` (per division, `[standings]` rows with `points`) |
| `brackets`, `groups` | `brackets` (pickers), `bracket` (`?bracket=`, columns of matchups; for a group, one per matchday + its table), `groups` (rows: `played`, `wins`, `losses`, `maps`, `mapDiff`, `destination`) |
| `stats` | `stats` (`?round=`, `?a=&b=` head to head): overview, wins, players, picks, MVPs, `roundOptions`, compare (rounds are named `Round · Division` when there are several divisions) |
| `register` | `registration` (`open` for players, `staffOpen` for staff applications (own dates in `scheduleOptions`), individual, form limits, staff roles without `host`, `requirements`: the same lines as `format.requirements`) + `me` |
| `screening` | `me.screening` (status, appeal, thread, `closedLabelKey`) |
| `my_team` | `me.next` (next match and what a win or a loss means), `me.tasks` (what the visitor still has to do), `me.composition` (players of each tier and how many are missing; empty without tiers), `me.team` (+ `players`), `me.isCaptain`, `me.isEditor`, `me.invites` (`canInvite`, `canRequest`, `received`, `requests`, `sent`, `requested`; answered with the `team.acceptInvite` / `rejectInvite` / `cancelInvite` buttons and the `team.invite` form). `teams` and `team_detail` also carry `me.invites`, for the `team.requestJoin` button |
| `rules` | `format` (also the context of custom pages). `/about` always works, but the nav lists it only once staff publish its sheet |

`nav` also lists `draft` (the captain draft room, a page of the app and not a sheet) once a
draft of the edition has started.

### Order, filters and pages of lists

Pure helpers in `apps/api/src/modules/edition/bbx-lists.ts`.

- **Order** of matches, lobbies and rounds: live first, then the closest upcoming (up to 6 h late
  still counts), without a date, overdue, and finished last (latest first). Mappools follow their
  rounds; staff go by role, hosts first. Rounds have no stored status: it is derived from their dates and the
  edition (`deriveRoundStatus`).
- **`?status=`** is `live`, `upcoming` or `finished` (cancelled counts as finished), not the raw `status`.
  Unknown filter values, and a `page`, `id`, `bracket`, `a` or `b` that is not valid, are ignored; `q` is cut to
  64 characters. Only an unknown `view` or `lng` answers 400.
- **`?limit=`** rows per page, 1–100 (20 by default) on every list view; not on detail views.
- **`filters`**: `status`, `round`, `division`, `tier` (each `{ value, options }`, or `null` when the view lacks it or
  there is nothing to choose), `limit`, `active` and `clearHref`. Status options carry `labelKey`.
  a sheet writes them as fields of `[filters]`, which the site draws with its `ListFilters` and other renderers as a GET form (see
  [site-pages-bbcode.md](site-pages-bbcode.md)). The site itself still needs JavaScript to show a page:
  Next streams it behind the loading state of the route.

Values arrive formatted so a template never computes:

- Dates: `{ at: ISO, label, dayLabel, timeLabel, zonedLabel }` in `lng`. `label` is always UTC
  (`"21 dic 2026, 18:00 UTC"`); `dayLabel`, `timeLabel` and `zonedLabel` (`"21 dic 2026, 12:00 GMT-6"`) use the
  `timezone` of the tournament settings, else of the edition, else UTC.
- Groups: `matchGroups` (matches, schedule, team and player detail: by phase `live`/`upcoming`/`finished`,
  then day), `lobbyGroups` (by day) and `staffGroups` hold the rows of the page, ready to print.
- Drawing: bracket rounds carry their `side` (`upper`, `lower`, `final`; null in groups) and nodes `winnerTo` / `loserTo`, which `[bracket]` places and joins; an undecided side of a node is null; groups carry `zones` for `[standings]`, beatmaps and slot counts
  (also in `games`, `rundown` and `stats.maps`) their `slotColor`/`color`, and beatmaps, pools their `mpCommands` to copy.
- Links: absolute `href` to the public site (`FRONTEND_URL`), pagination `prevHref`/`nextHref` and
  `pageHref` (`…?page={page}`, keeps the search, filters and `limit`) for `[pagination href=…]`.
- Images: `logoUrl`, `avatarUrl`, `flagUrl` (flagcdn), `coverUrl`, `bannerUrl`.
- Labels: `scoreLabel` (`"5 - 3"` / `"vs"`), `rankLabel` (`"#12,345"`), `modsLabel` (`"HD+HR"` / `"NM"`),
  `starLabel` (`"6.42★"`), plus `isLive` / `isFinished` next to the raw `status`.
- Texts from the locale catalogs are **not** translated by the API: `labelKey` (nav items, status filter, staff
  roles, rundown steps) or any `…LabelKey` (`statusLabelKey`, `me.screening.closedLabelKey`,
  `me.screening.appealStatusLabelKey`) is a path inside `messages` of
  `GET /bbx/messages` (`edition.staffRoles.host`); the renderer fills the `label` / `…Label` next to it
  and passes `messages` to the templates as `t`. Texts used by the templates have no `{placeholders}`:
  nothing fills them. A text named by a `labelKey` may have them: the `labelVars` (`…LabelVars`) next to it
  hold the values (`format`, `me.next`, `me.tasks`). Custom pages carry `label` already.
- Statuses come with `statusTone` (`neutral`, `info`, `success`, `warning`, `error`) for `[badge type=…]`
  and `statusLabelKey` (`edition.statuses.<kind>.<status>`, from `STATUS_LABELS` in contracts). Templates print
  `statusLabel`, never the raw `status`; a status without a text arrives with `statusLabel` already readable.

`?preview=1` with a staff session (`ReadDashboard`) builds the context with drafts and is never
cached (the dashboard editor and draft editions use it). `GET /bbx/manifest` lists the views
(sources, params, roots, realtime prefixes), `bbxlang` (`BBX_SUPPORTED_BBXLANG`, `^0.8.0`) and
the site actions (`BBX_SITE_ACTIONS`).

## Caching and versioning

- Edition contexts are cached in Redis for 5 min under the **edition generation**
  (`ot:edition-gen:{id}`), a counter that `@osutourney/realtime` bumps on every realtime fan-out
  to `edition:{id}` (every audited change and domain event of the edition). Any change to the
  edition is visible on the next request. Tournament-level changes (name, logo) reach edition
  contexts within the 5 min TTL; the tournament hub context is cached 2 min.
- Responses carry a weak `ETag` (Express, hash of the body) and `Cache-Control: public,
  max-age=30`; `If-None-Match` answers 304. With a user session (`me`) the response is
  `private, no-store`.
- Redis down → computed on every request (logged as `bbx.cache.*`).
- The Redis keys carry `CONTEXT_SHAPE` (`bbx.controller.ts`): bump it when the shape of the context
  changes, so a deploy never serves contexts cached by the previous version.
- The sheets staff publish are cached by the web for 60 s; saving, publishing or restoring in the dashboard
  editor drops that cache (`refresh-site-pages.ts`). Each web replica has its own: the others show it within 60 s.
- `contextVersion` changes only on breaking changes; new optional roots and sources do not
  bump it. Check `GET /bbx/manifest` for the views and roots you can rely on.
