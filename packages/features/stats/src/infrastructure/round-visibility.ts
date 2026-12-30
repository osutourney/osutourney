import {
  canViewRoundStatsOnSite,
  isRoundActive,
  normalizeRoundStatsVisibility,
} from '@osutourney/contracts/competition';
import type { Database } from '@osutourney/database';
import { rounds } from '@osutourney/database/competition';
import { phases } from '@osutourney/database/edition';
import { divisions } from '@osutourney/database/tournament';
import { eq } from 'drizzle-orm';
import { roundsForEdition, type SiteRoundStatsMeta, SiteStatsVisibilityError, asRecord } from './stats-shared.js';

/** Which rounds of an edition may show their statistics to the public. */
export class RoundVisibility {
  constructor(
    private readonly db: Database,
  ) {}

  /** Rounds for the public stats picker; the ones turned off are only for `manageAll`. */
  async siteRoundStatsMeta(
    editionId: number,
    viewerHasManageAll: boolean,
  ): Promise<SiteRoundStatsMeta[]> {
    const rows = await this.db.select({
      id: rounds.id,
      name: rounds.name,
      index: rounds.index,
      division_id: rounds.division_id,
      settings: rounds.settings,
      startsAt: rounds.startsAt,
      endsAt: rounds.endsAt,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(roundsForEdition(editionId))
      .orderBy(rounds.index, rounds.id);

    return rows.filter((row) => viewerHasManageAll || isRoundActive(row.settings)).map((row) => {
      const settings = asRecord(row.settings);
      const statsVisibility = normalizeRoundStatsVisibility(settings.statsVisibility);
      return {
        id: row.id,
        name: row.name,
        index: row.index,
        divisionId: row.division_id,
        statsVisibility,
        visible: canViewRoundStatsOnSite(statsVisibility, viewerHasManageAll),
        startsAt: row.startsAt ?? null,
        endsAt: row.endsAt ?? null,
      };
    });
  }

  /**
   * Resolve which rounds may contribute to site stats for this viewer.
   * When `roundId` is set and not visible → throws SiteStatsVisibilityError.
   */
  async resolveSiteVisibleRoundIds(
    editionId: number,
    viewerHasManageAll: boolean,
    roundId?: number,
  ): Promise<number[]> {
    const meta = await this.siteRoundStatsMeta(editionId, viewerHasManageAll);
    if (roundId != null) {
      const target = meta.find((row) => row.id === roundId);
      if (!target) throw new SiteStatsVisibilityError('Round not found', 'ROUND_NOT_FOUND');
      if (!target.visible) {
        throw new SiteStatsVisibilityError('Round stats are private', 'ROUND_PRIVATE');
      }
      return [roundId];
    }
    return meta.filter((row) => row.visible).map((row) => row.id);
  }
}
