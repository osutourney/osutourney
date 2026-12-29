import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { createCompetitionStore, createRoundRepository } from '@osutourney/competition';
import { createAuditWriter } from '@osutourney/audit';
import { createBracketRepository, createCompetitionRepository, listRoundsByIds } from '@osutourney/competition';
import { readDivisionRoundEditionId } from '@osutourney/competition';
import { loadDraftLocks } from '@osutourney/competition';
import { DB_READ, DB_WRITE } from '../data.module.js';

/** Competition's data access for its controllers: they never hold the database. */
@Injectable()
export class CompetitionStores {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  read() { return createCompetitionStore(this.dbRead); }
  write() { return createCompetitionStore(this.dbWrite); }
  rounds() { return createRoundRepository(this.dbRead, this.dbWrite); }
  brackets() { return createBracketRepository(this.dbRead, this.dbWrite); }
  competition() { return createCompetitionRepository(this.dbRead, this.dbWrite); }
  audit() { return createAuditWriter(this.dbWrite); }
  roundsByIds(ids: number[]) { return listRoundsByIds(this.dbRead, ids); }
  divisionRoundEditionId(roundId: number) { return readDivisionRoundEditionId(this.dbRead, roundId); }
  draftLocks(mappoolId: Parameters<typeof loadDraftLocks>[1]) { return loadDraftLocks(this.dbRead, mappoolId); }
  /** What the public bracket bundle is built from. */
  bundleSources<T>(roster: T) { return { dbRead: this.dbRead, dbWrite: this.dbWrite, roster }; }
}
