import { readTournament } from '@osutourney/tournament';
import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { readEditionWithTournament } from '@osutourney/edition';
import { createLadderStore, LadderService } from '@osutourney/ladder';
import { listTeamsByIds, readTeam } from '@osutourney/roster';
import { listActiveDivisions, readDivision } from '@osutourney/tournament';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { LadderController, SiteLadderController } from './ladder.controller.js';

@Module({
  imports: [IdentityModule, RosterModule],
  controllers: [LadderController, SiteLadderController],
  providers: [{
    provide: LadderService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) =>
      new LadderService(createLadderStore({ dbRead, dbWrite }), (entry) => recordAudit(dbWrite, entry), {
        readTeam: (teamId) => readTeam(dbRead, teamId),
        listTeams: (ids) => listTeamsByIds(dbRead, ids),
        readEdition: async (editionId) => (await readEditionWithTournament(dbRead, editionId, readTournament))?.edition,
        listActiveDivisions: (editionId) => listActiveDivisions(dbRead, editionId),
        readDivision: (divisionId) => readDivision(dbRead, divisionId),
      }),
  }],
  exports: [LadderService],
})
export class LadderModule {}
