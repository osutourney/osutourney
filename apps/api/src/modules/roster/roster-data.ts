import { listUsers } from '@osutourney/identity';
import { Inject, Injectable } from '@nestjs/common';
import type { Database } from '@osutourney/database';
import { listSitePlayers, listEditionTeamNames, listSiteStaff } from '@osutourney/roster';
import { mergeEditionSettings } from '@osutourney/edition';
import { DB_READ, DB_WRITE } from '../data.module.js';

/** Roster reads of the public site, and the one write the announcement leaves on the edition. */
@Injectable()
export class RosterData {
  constructor(
    @Inject(DB_READ) private readonly dbRead: Database,
    @Inject(DB_WRITE) private readonly dbWrite: Database,
  ) {}

  sitePlayers(editionId: Parameters<typeof listSitePlayers>[1]) { return listSitePlayers(this.dbRead, editionId, listUsers); }
  teamNames(editionId: Parameters<typeof listEditionTeamNames>[1]) { return listEditionTeamNames(this.dbRead, editionId); }
  siteStaff(editionId: number) { return listSiteStaff(this.dbRead, editionId, listUsers); }
  saveEditionSettings(editionId: number, settings: Parameters<typeof mergeEditionSettings>[2]) {
    return mergeEditionSettings(this.dbWrite, editionId, settings);
  }
}
