# Miliastry redesign: status of phase 1

Tracks the functional redesign requested on 2026-12-30 (OsuTourney → Miliastry) against the code.
It records what exists, what is missing and what still needs a product decision. It is not a rule
page: the rules in force stay in `docs/ai/`.

## Phase 1

| Requirement | State | Notes |
| --- | --- | --- |
| Miliastry style on local tokens | Done | Fonts, neutrals, shapes, motion and rules from `miliastry-ui`, in `packages/tokens` and `packages/ui`. Torus files are not committed (commercial typeface, public repository): a deploy puts them in `public/fonts/torus/` |
| Move to `miliastry-ui` components | Later | Out of scope for phase 1 |
| Join a team from the edition site and Discord | Done | `team.requestJoin` button, `/team join`, `POST /user/editions/:id/teams/:teamId/join-requests` |
| Team sheet open to every member | Done | `my_team.bbx` |
| Assign and revoke the sheet editor | Done | The captain grants it from the sheet members; editors generate lineups |
| Vocabulary: team sheet, referee console, page templates | Done | UI catalogs of web and desktop referee |
| Discord link asked only when needed | Done | Exploring is open; it is asked to register or to create a tournament |
| Tournament owns the Discord guild (`main_guild_id`), `/dashboard` and `/my-tourneys` | Done | Migration `0036` gives each existing tournament to its longest-standing host. Old `/dashboard/:guild_id/...` routes are gone. One server per tournament for now; API keys, tickets and donations stay keyed by server |
| Quick creation, three-block edition form, four visible stages | Done | An edition can start from an earlier one: mode, format, access, match rules and theme, not dates, players or results |
| Desks per staff role with a role switcher, Regional Host hidden | Done | `lib/role-desks.ts`: staff with more than one job switch desks in the sidebar. A desk only narrows what capabilities already allow |
| Licenses per tournament | Done | 2 free editions a year per tournament, one-time edition credits ([billing](billing.md)). Migration `0037` turns donated time into credits. Needs the three Paddle prices |
| Referee with `!panic` and clean takeover | Done | `packages/autoreferee` (`panic.test.ts`) |
| Referee immutable logs | Done | `audit_logs` (referee actions, scores, draft, panic and takeover) is append-only in the database, migration `0038`. Room chat is not stored |
| Screening without automatic rejection | Done | Rejecting is a staff action; automatic approval only takes undecided players |
| Seeding formulas public, versioned and immutable | Done | `/docs/seeding`; results keep the formula version they were ranked with, and a test pins each version. Version 2 fixes `percent_difference`, which equalled `percent_max` |

## Open decisions

1. **Supporter perks.** A supporter badge and discounts for general donations were proposed and
   are not built; nothing advertises them.
