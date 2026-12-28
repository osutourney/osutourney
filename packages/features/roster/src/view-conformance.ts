/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { Conforms, Expect, TeamView, PlayerView, StaffMemberView } from '@osutourney/contracts';
import type { teams, players, staffMembers } from '@osutourney/database';

export type ViewConformance = [
  Expect<Conforms<typeof teams.$inferSelect, TeamView>>,
  Expect<Conforms<typeof players.$inferSelect, PlayerView>>,
  Expect<Conforms<typeof staffMembers.$inferSelect, StaffMemberView>>,
];
