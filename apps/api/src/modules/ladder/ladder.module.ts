import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { LadderService } from '@osutourney/ladder';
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
      new LadderService({ dbRead, dbWrite }, (entry) => recordAudit(dbWrite, entry)),
  }],
  exports: [LadderService],
})
export class LadderModule {}
