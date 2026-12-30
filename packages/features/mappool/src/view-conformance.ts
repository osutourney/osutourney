/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { MappoolView, BeatmapView } from '@osutourney/contracts/entity-views';
import type { Conforms, Expect } from '@osutourney/contracts/view-conforms';
import type { mappools, beatmaps } from '@osutourney/database/mappool';

export type ViewConformance = [
  Expect<Conforms<typeof mappools.$inferSelect, MappoolView>>,
  // A view is a map of a pool; only retired ones have none.
  Expect<Conforms<Omit<typeof beatmaps.$inferSelect, 'mappool_id'> & { mappool_id: number }, BeatmapView>>,
];
