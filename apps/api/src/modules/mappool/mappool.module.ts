import { recordMappoolReleased } from '@osutourney/wiring';
import { IMAGE_COLUMNS } from '../media/media-sources.js';
import { communitySources } from '../community/community-sources.js';
import { mappoolDirectory } from './mappool-directory.js';
import { PoolReads } from './pool-reads.js';
import { wasMapPlayed } from '@osutourney/competition';
import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import { CommunityService, createCommunityStore } from '@osutourney/community';
import { createBlobStore, loadStorageConfig, releaseImages } from '@osutourney/media';
import { loadApiEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { createMappoolStore, createOsuBeatmapFetcher, MappoolService } from '@osutourney/mappool';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { ReplayController } from './replay.controller.js';
import { MappoolController } from './mappool.controller.js';
import { SiteMappoolController } from './site-mappool.controller.js';
import { PackDownloadController } from './pack-download.controller.js';

@Module({
  imports: [IdentityModule, RosterModule, PlatformModule],
  controllers: [MappoolController, ReplayController, SiteMappoolController, PackDownloadController],
  providers: [PoolReads, {
    // Vote counts only: the access rules live with CommunityModule, which depends on this module.
    provide: CommunityService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => new CommunityService(createCommunityStore({ dbRead, dbWrite }), {}, communitySources(dbRead)),
  }, {
    provide: MappoolService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => {
      const env = loadApiEnv();
      const osu = createOsuBeatmapFetcher(env);
      const service = new MappoolService(
        createMappoolStore({ dbRead, dbWrite }, wasMapPlayed),
        env.REDIS_URL,
        (entry) => recordAudit(dbWrite, entry),
        mappoolDirectory(dbRead),
        osu,
      );
      const storage = createBlobStore(loadStorageConfig(loadApiEnv()));
      service.useReplayStore(storage);
      service.useReleaseNotice((mappoolId) => recordMappoolReleased(dbWrite, mappoolId));
      service.useImageRelease((urls) => releaseImages(dbWrite, storage, IMAGE_COLUMNS, urls));
      return service;
    },
  }],
  exports: [MappoolService],
})
export class MappoolModule {}
