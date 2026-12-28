/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { Conforms, Expect, TournamentView, DivisionView } from '@osutourney/contracts';
import type { tournaments, divisions } from '@osutourney/database';

export type ViewConformance = [
  Expect<Conforms<typeof tournaments.$inferSelect, TournamentView>>,
  Expect<Conforms<typeof divisions.$inferSelect, DivisionView>>,
];
