import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import { loadEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { createOsuBeatmapFetcher, MappoolService } from '@osutourney/mappool';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { MappoolController } from './mappool.controller.js';
import { SiteMappoolController } from './site-mappool.controller.js';

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule],
  controllers: [MappoolController, SiteMappoolController],
  providers: [{
    provide: MappoolService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => {
      const env = loadEnv();
      const osu = createOsuBeatmapFetcher(env);
      return new MappoolService(
        { dbRead, dbWrite },
        env.REDIS_URL,
        (entry) => recordAudit(dbWrite, entry),
        osu,
      );
    },
  }],
  exports: [MappoolService],
})
export class MappoolModule {}
