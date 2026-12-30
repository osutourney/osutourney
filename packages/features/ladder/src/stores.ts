/** What ladder needs from its own tables. The rules depend on this; `infrastructure/` answers it. */
import type { UpsertPlacementDto } from '@osutourney/contracts';
import type { editionPlacements } from '@osutourney/database/ladder';

export type PlacementRow = typeof editionPlacements.$inferSelect;

export type LadderStore = {
  /** A team has one placement per edition: saving again moves it. */
  savePlacement(input: UpsertPlacementDto): Promise<PlacementRow | undefined>;
  /** Oldest first. */
  placementsOfDivision(editionId: number, divisionId: number): Promise<PlacementRow[]>;
  placementsOfEdition(editionId: number): Promise<PlacementRow[]>;
};
