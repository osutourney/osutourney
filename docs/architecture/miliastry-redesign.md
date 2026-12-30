# Miliastry redesign: status of phase 1

Tracks the functional redesign requested on 2026-12-30 (OsuTourney → Miliastry) against the code.
It records what exists, what is missing and what still needs a product decision. It is not a rule
page: the rules in force stay in `docs/ai/`.

## Phase 1

| Requirement | State | Notes |
| --- | --- | --- |
| Blue and purple accents on local tokens | Partial | `packages/tokens/src/tokens.css`. Fonts, radii and density stay as they were: `miliastry-ui` is not available to copy them from |
| Mirror architecture of `miliastry-ui` | Pending | Needs the package layout or a description of it |
| Join a team from the edition site and Discord | Done | `team.requestJoin` button, `/team join`, `POST /user/editions/:id/teams/:teamId/join-requests` |
| Team sheet open to every member | Done | `my_team.bbx` |
| Assign and revoke the sheet editor | Blocked | `teams.editorPlayerIds` grants nothing: every member already edits the sheet (`team-access.ts`) |
| Vocabulary: team sheet, referee console, page templates | Done | UI catalogs of web and desktop referee |
| Discord link asked only when needed | Partial | Exploring is open and the register view guides the link. Creating a tournament still hangs from a guild |
| Tournament owns the Discord guild (`main_guild_id`), `/dashboard` and `/my-tourneys` | Pending | `tournaments.guild_id` is `NOT NULL`; entitlements, API keys and tickets are keyed by guild |
| Creation in three blocks, edition cloning, four visible states | Pending | Depends on the ownership change |
| Desks per staff role, Regional Host hidden | Pending | Depends on the ownership change |
| Licenses per tournament | Blocked | See open decisions |
| Referee with `!panic` and clean takeover | Done | `packages/autoreferee` (`panic.test.ts`) |
| Referee immutable logs | Not verified | |
| Screening without automatic rejection | Done | Rejecting is a staff action; automatic approval only takes undecided players |
| Seeding formulas public, versioned and immutable | Pending | Methods are listed in `seedingMethodSchema`; none carries a version |

## Open decisions

1. **Sheet editor.** What may an editor do that a member may not? Either members become
   read-only, or the editor gets the captain-only actions of the sheet (generate lineups).
2. **Licenses.** Price of Full and of the bundles; whether the free "2 editions per year" counts
   calendar years or a rolling 12 months, and drafts or only published editions; what happens to
   donor time already paid; which automations the free tier keeps.
3. **Existing tournaments.** Whether each one keeps its current guild as `main_guild_id`, and
   whether old `/dashboard/:guild_id/...` links must redirect.
