import { mediaSources } from './media-sources.js';
import { PoolReads } from '../mappool/pool-reads.js';
import { loadApiEnv } from '@osutourney/config';
import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { createMediaStore, createBlobStore, loadStorageConfig, MediaService } from '@osutourney/media';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { MediaController } from './media.controller.js';
import { createQueuedImageOptimizer } from './image-optimizer.js';

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule],
  controllers: [MediaController],
  providers: [PoolReads, {
    provide: MediaService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) =>
      new MediaService(createMediaStore({ dbRead, dbWrite }), createBlobStore(loadStorageConfig(loadApiEnv())), createQueuedImageOptimizer(loadApiEnv().REDIS_URL), mediaSources({ dbRead, dbWrite }), (entry) => recordAudit(dbWrite, entry)),
  }],
})
export class MediaModule {}
