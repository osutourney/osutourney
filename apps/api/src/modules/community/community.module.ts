import { Module } from '@nestjs/common';
import { CommunityService } from '@osutourney/community';
import type { Database } from '@osutourney/database';
import { MappoolService } from '@osutourney/mappool';
import { EditionResolverService, StaffPermissionService } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MappoolModule } from '../mappool/mappool.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { CommunityController } from './community.controller.js';
import { subjectPolicies } from './subject-policies.js';

@Module({
  imports: [IdentityModule, RosterModule, MappoolModule],
  controllers: [CommunityController],
  providers: [{
    provide: CommunityService,
    inject: [DB_READ, DB_WRITE, StaffPermissionService, EditionResolverService, GuildAdminAccessService, MappoolService],
    useFactory: (
      dbRead: Database,
      dbWrite: Database,
      permissions: StaffPermissionService,
      editions: EditionResolverService,
      guildAdmin: GuildAdminAccessService,
      mappools: MappoolService,
    ) => new CommunityService({ dbRead, dbWrite }, subjectPolicies({ permissions, editions, guildAdmin }, mappools)),
  }],
  exports: [CommunityService],
})
export class CommunityModule {}
