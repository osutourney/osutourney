/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { Conforms, Expect, TournamentView, DivisionView, DivisionListItemView } from '@osutourney/contracts';
import type { tournaments, divisions } from '@osutourney/database';
import type { PresentedDivision } from './domain/index.js';

export type ViewConformance = [
  Expect<Conforms<typeof tournaments.$inferSelect, TournamentView>>,
  Expect<Conforms<typeof divisions.$inferSelect, DivisionView>>,
  Expect<Conforms<typeof divisions.$inferSelect & Pick<PresentedDivision, 'level' | 'ladder' | 'isDefault' | 'sortOrder'>, DivisionListItemView>>,
];
