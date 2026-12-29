/** Stops compiling when a column a client depends on is renamed, removed or changes type. */
import type { Conforms, Expect, MappoolView, BeatmapView } from '@osutourney/contracts';
import type { mappools, beatmaps } from '@osutourney/database';

export type ViewConformance = [
  Expect<Conforms<typeof mappools.$inferSelect, MappoolView>>,
  Expect<Conforms<typeof beatmaps.$inferSelect, BeatmapView>>,
];
