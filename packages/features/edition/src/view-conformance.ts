/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { Conforms, Expect, EditionView } from '@osutourney/contracts';
import type { editions } from '@osutourney/database';

export type ViewConformance = [
  Expect<Conforms<typeof editions.$inferSelect, EditionView>>,
];
