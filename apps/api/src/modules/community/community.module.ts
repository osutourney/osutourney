import { communitySources } from './community-sources.js';
import { Module } from '@nestjs/common';
import { createAuditWriter } from '@osutourney/audit';
import { CommunityService, createCommunityStore, EventService, FeedbackPlaces, FollowService } from '@osutourney/community';
import type { Database } from '@osutourney/database';
import { MappoolService } from '@osutourney/mappool';
import { EditionResolverService, StaffPermissionService } from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import { IdentityModule } from '../identity/identity.module.js';
import { MappoolModule } from '../mappool/mappool.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { CommunityController, FollowController } from './community.controller.js';
import { SiteCommunityController } from './site-community.controller.js';
import { EventsController } from './events.controller.js';
import { EventDiscordPicker } from './event-discord-targets.js';
import { loadApiEnv } from '@osutourney/config';
import { DiscordGuildService } from '@osutourney/discord-bot';
import { SiteEventsController } from './site-events.controller.js';
import { subjectPolicies } from './subject-policies.js';

@Module({
  imports: [IdentityModule, RosterModule, MappoolModule],
  controllers: [FollowController, CommunityController, SiteCommunityController, EventsController, SiteEventsController],
  providers: [{
    provide: EventDiscordPicker,
    inject: [DB_READ],
    useFactory: (dbRead: Database) => new EventDiscordPicker(
      new DiscordGuildService(loadApiEnv().DISCORD_BOT_TOKEN), communitySources(dbRead),
    ),
  }, {
    provide: EventService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => new EventService(
      createCommunityStore({ dbRead, dbWrite }), communitySources(dbWrite), createAuditWriter(dbWrite),
    ),
  }, {
    provide: FollowService,
    inject: [DB_READ, DB_WRITE],
    useFactory: (dbRead: Database, dbWrite: Database) => new FollowService(createCommunityStore({ dbRead, dbWrite }), communitySources(dbWrite)),
  }, {
    provide: FeedbackPlaces,
    inject: [DB_READ],
    useFactory: (dbRead: Database) => new FeedbackPlaces(communitySources(dbRead)),
  }, {
    provide: CommunityService,
    inject: [DB_READ, DB_WRITE, StaffPermissionService, EditionResolverService, GuildAdminAccessService, MappoolService],
    useFactory: (
      dbRead: Database,
      dbWrite: Database,
      permissions: StaffPermissionService,
      editions: EditionResolverService,
      guildAdmin: GuildAdminAccessService,
      mappools: MappoolService,
    ) => new CommunityService(createCommunityStore({ dbRead, dbWrite }), subjectPolicies(
      { permissions, editions, guildAdmin }, mappools, new FeedbackPlaces(communitySources(dbRead)),
    ), communitySources(dbRead)),
  }],
  exports: [CommunityService],
})
export class CommunityModule {}
