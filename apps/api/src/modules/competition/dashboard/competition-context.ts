import { Inject, NotFoundException, Injectable } from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import { divisions, phases, players, rounds, users, type Database } from '@osutourney/database';
import {
  refreshEditionCompetition,
  DrizzleBracketRepository,
  DrizzleCompetitionRepository,
  DrizzleRoundRepository,
  createCompetitionStore,
} from '@osutourney/competition';
import { eq, sql } from 'drizzle-orm';
import { DB_READ, DB_WRITE } from '../../data.module.js';
import { competitionLog } from '../competition-runtime.js';

/** Repositories and follow-ups that the dashboard competition controllers share. */
@Injectable()
export class CompetitionContext {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  rounds() { return new DrizzleRoundRepository(this.dbRead, this.dbWrite); }

  brackets() { return new DrizzleBracketRepository(this.dbRead, this.dbWrite); }

  competition() { return new DrizzleCompetitionRepository(this.dbRead, this.dbWrite); }

  audit() { return createAuditWriter(this.dbWrite); }

  /** Edition of a round whether it hangs from a division (V1) or a legacy phase. */
  async findEditionIdForRound(roundId: number): Promise<number | null> {
    const [row] = await this.dbRead.select({ edition_id: sql<number | null>`coalesce(${divisions.edition_id}, ${phases.edition_id})` })
      .from(rounds)
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .where(eq(rounds.id, roundId))
      .limit(1);
    return row?.edition_id ?? null;
  }

  /** Rounds drive statuses and brackets: any change here refreshes both, never failing the request. */
  async refreshCompetition(editionId: number | null) {
    if (editionId == null) return;
    try {
      await refreshEditionCompetition(createCompetitionStore(this.dbRead), createCompetitionStore(this.dbWrite), this.audit(), editionId);
    } catch (error) {
      competitionLog.warn('competition.refresh_failed', { editionId, error: String(error) });
    }
  }

  private async editionIdForRound(roundId: number): Promise<number> {
    const [row] = await this.dbRead.select({ edition_id: divisions.edition_id })
      .from(rounds)
      .innerJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(eq(rounds.id, roundId))
      .limit(1);
    if (!row?.edition_id) throw new NotFoundException('Round not found');
    return row.edition_id;
  }

  screening() {
    return {
      getPlayer: async (playerId: number) => {
        const [row] = await this.dbRead.select({
          id: players.id,
          status: players.status,
          edition_id: players.edition_id,
          osuId: users.osuId,
        }).from(players)
          .innerJoin(users, eq(players.user_id, users.id))
          .where(eq(players.id, playerId))
          .limit(1);
        return row
          ? { id: row.id, status: row.status, edition_id: row.edition_id, osu_id: row.osuId }
          : undefined;
      },
    };
  }
}
