import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { setTournamentVerified, findTournamentIds } from '@osutourney/tournament';
import { createAuditWriter } from '@osutourney/audit';
import { createClientTokenRepository } from '@osutourney/identity';
import { listJobRuns } from '@osutourney/jobs';
import { DB_READ, DB_WRITE } from '../data.module.js';

/** Data behind the platform controllers. */
@Injectable()
export class PlatformData {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  setVerified(tournamentId: number, verified: boolean) { return setTournamentVerified(this.dbWrite, tournamentId, verified); }
  audit() { return createAuditWriter(this.dbWrite); }
  clientTokens() { return createClientTokenRepository(this.dbWrite, this.dbRead); }
  tournamentIds(ids: number[]) { return findTournamentIds(this.dbRead, ids); }
  jobRuns(query: Parameters<typeof listJobRuns>[1]) { return listJobRuns(this.dbRead, query); }
}
