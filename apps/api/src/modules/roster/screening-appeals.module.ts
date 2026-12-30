import { mediaSources } from '../media/media-sources.js';
import { rosterSources } from './roster-sources.js';
import { loadApiEnv } from '@osutourney/config';
import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { createMediaStore, createBlobStore, loadStorageConfig, MediaService } from '@osutourney/media';
import { ScreeningAppealService, createRosterStore } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { createQueuedImageOptimizer } from '../media/image-optimizer.js';

@Module({
  providers: [{
    provide: ScreeningAppealService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => {
      const db = { dbRead, dbWrite };
      const media = new MediaService(createMediaStore(db), createBlobStore(loadStorageConfig(loadApiEnv())), createQueuedImageOptimizer(loadApiEnv().REDIS_URL), mediaSources(db));
      return new ScreeningAppealService(
        createRosterStore(db),
        (entry) => recordAudit(dbWrite, entry),
        { save: (screeningId, file) => media.saveAppealAttachment(screeningId, file) },
        rosterSources(db),
      );
    },
  }],
  exports: [ScreeningAppealService],
})
export class ScreeningAppealsModule {}
