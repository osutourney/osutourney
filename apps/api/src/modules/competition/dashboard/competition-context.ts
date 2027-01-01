import { CompetitionObserver } from '../competition-observer.js';
import { listUsers } from '@osutourney/identity';
import { competitionSources } from '@osutourney/wiring';
import { Inject, Injectable } from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import {
  listStaffedLobbies,
  createBracketRepository,
  createCompetitionRepository,
  createRoundRepository,
  readRoundEditionId,
} from '@osutourney/competition';
import { readScreeningPlayer } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../../data.module.js';

/** Repositories and follow-ups that the dashboard competition controllers share. */
@Injectable()
export class CompetitionContext {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  rounds() { return createRoundRepository(this.dbRead, this.dbWrite, competitionSources); }

  brackets() { return createBracketRepository(this.dbRead, this.dbWrite, competitionSources); }

  competition() { return createCompetitionRepository(this.dbRead, this.dbWrite, competitionSources); }

  audit() { return createAuditWriter(this.dbWrite); }

  users(ids: number[]) { return listUsers(this.dbRead, ids); }

  staffedLobbies(editionId: number) { return listStaffedLobbies(this.dbRead, editionId); }

  findEditionIdForRound(roundId: number): Promise<number | null> {
    return readRoundEditionId(this.dbRead, roundId, competitionSources);
  }

  observer() { return new CompetitionObserver(this.dbRead, this.dbWrite); }

  screening() {
    return {
      getPlayer: (playerId: number) => readScreeningPlayer(this.dbRead, playerId, listUsers),
    };
  }
}
