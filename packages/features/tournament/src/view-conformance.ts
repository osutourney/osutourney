/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { TournamentView, DivisionView, DivisionListItemView } from '@osutourney/contracts/entity-views';
import type { Conforms, Expect } from '@osutourney/contracts/view-conforms';
import type { tournaments, divisions } from '@osutourney/database/tournament';
import type { PresentedDivision } from './domain/index.js';

export type ViewConformance = [
  Expect<Conforms<typeof tournaments.$inferSelect, TournamentView>>,
  Expect<Conforms<typeof divisions.$inferSelect, DivisionView>>,
  Expect<Conforms<typeof divisions.$inferSelect & Pick<PresentedDivision, 'level' | 'ladder' | 'isDefault' | 'sortOrder'>, DivisionListItemView>>,
];
