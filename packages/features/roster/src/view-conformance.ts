/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type {
  TeamView,
  PlayerView,
  StaffMemberView,
  TeamListItemView,
  PlayerListItemView,
  StaffListItemView,
} from '@osutourney/contracts/entity-views';
import type { Conforms, Expect } from '@osutourney/contracts/view-conforms';
import type { teams, players, staffMembers } from '@osutourney/database/roster';
import type { RosterTeams } from './application/roster-teams.js';
import type { StaffRegistry } from './application/staff-registry.js';

/** A list row as the query builds it; `team_name` is joined by the controller. */
type Listed<Query extends (...args: never[]) => unknown> = Awaited<ReturnType<Query>> extends (infer Row)[] ? Row : never;

export type ViewConformance = [
  Expect<Conforms<typeof teams.$inferSelect, TeamView>>,
  Expect<Conforms<typeof players.$inferSelect, PlayerView>>,
  Expect<Conforms<typeof staffMembers.$inferSelect, StaffMemberView>>,
  Expect<Conforms<Listed<RosterTeams['listTeamsByEdition']>, TeamListItemView>>,
  Expect<Conforms<Listed<RosterTeams['listPlayers']> & { team_name: string | null }, PlayerListItemView>>,
  Expect<Conforms<Listed<StaffRegistry['listStaff']>, StaffListItemView>>,
];
