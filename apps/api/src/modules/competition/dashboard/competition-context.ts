import { Inject, Injectable } from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import {
  refreshEditionCompetition,
  DrizzleBracketRepository,
  DrizzleCompetitionRepository,
  DrizzleRoundRepository,
  createCompetitionStore,
  readRoundEditionId,
} from '@osutourney/competition';
import { readScreeningPlayer } from '@osutourney/roster';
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

  findEditionIdForRound(roundId: number): Promise<number | null> {
    return readRoundEditionId(this.dbRead, roundId);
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

  screening() {
    return {
      getPlayer: (playerId: number) => readScreeningPlayer(this.dbRead, playerId),
    };
  }
}
