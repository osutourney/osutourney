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
| Quick creation, three-block edition form, four visible stages | Done | Quick creation opens the first edition. The form offers team size and format preset (single elimination, qualifiers, groups, captain draft, Suiji), links the Discord server and can go straight to the pools. An edition can start from an earlier one: mode, access, match rules and theme, not dates, players or results |
| Host overview, role chip | Done | The edition root shows hosts the stage, the next step and every desk; other roles go to their desk. The header names the desk |
| Mapper sees only their maps | Done | Enforced by the API (`pool-visibility.ts`), which also keeps unpublished pools from staff with no job on them. A map is theirs when `mapper` holds their osu! name |
| `miliastry-ui` rules: custom controls, tooltips, motion, feedback, windows | Done | `packages/ui/src/feedback` (ripple, synthesized sounds, styled tooltips, movable dialogs); sounds and reduced motion are set in `/settings`; dark by default |
| Desks per staff role with a role switcher, Regional Host hidden | Done | `lib/role-desks.ts`: staff with more than one job switch desks in the sidebar. A desk only narrows what capabilities already allow |
| Brand console: typography | Done | `theme.font`, one of four self-hosted families; frozen with a completed edition |
| Match console by steps | Done | Setup → Draft → Scores → Finish leads the web lobby page; it opens on the step the match has reached |
| Seasonal atmosphere | Done | Washes, glows and particles behind the content, with Halloween and Christmas; off with reduced motion |
| Cloning an edition keeps the Discord layout | Done | Categories, channels and roles, without the ids created for the earlier edition |
| Broadcast and referee desks | Done | Broadcast opens on the day agenda, referee on their own queue |
| Licenses per tournament | Done | 2 free editions a year per tournament, one-time edition credits ([billing](billing.md)). Migration `0037` turns donated time into credits. Needs the three Paddle prices |
| Referee with `!panic` and clean takeover | Done | `packages/autoreferee` (`panic.test.ts`) |
| Referee immutable logs | Done | `audit_logs` (referee actions, scores, draft, panic and takeover) is append-only in the database, migration `0038`. Room chat is not stored |
| Screening without automatic rejection | Done | Rejecting is a staff action; automatic approval only takes undecided players |
| Seeding formulas public, versioned and immutable | Done | `/docs/seeding`; results keep the formula version they were ranked with, and a test pins each version. Version 2 fixes `percent_difference`, which equalled `percent_max` |

## Open decisions

1. **Supporter perks.** The requirement keeps ecosystem-wide donations for discounts or perks on
   licenses. Neither is built, and nothing advertises them: the discount and the perk need deciding.
