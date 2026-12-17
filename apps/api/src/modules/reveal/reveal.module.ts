import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { RevealService } from '@osutourney/reveal';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { RevealController } from './reveal.controller.js';

@Module({
  imports: [RosterModule],
  controllers: [RevealController],
  providers: [{
    provide: RevealService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) =>
      new RevealService({ dbRead, dbWrite }, (entry) => recordAudit(dbWrite, entry)),
  }],
})
export class RevealModule {}
