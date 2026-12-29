import { rosterSources } from './roster-sources.js';
import { editionSources } from './edition-sources.js';
import { RosterData } from './roster-data.js';
import { Module, forwardRef } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import { loadEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { NotifyService } from '@osutourney/notify';
import {
  createOsuUserFetcher,
  EditionResolverService,
  RosterService,
  StaffPermissionService,
  TeamDraftService,
} from '@osutourney/roster';
import { QUEUE_NAMES } from '@osutourney/contracts';
import { createQueue, createTurnScheduler } from '@osutourney/queue';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { DiscordBotModule } from '../discord-bot/discord-bot.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { DiscordRoleSyncService } from './discord-role-sync.service.js';
import { RosterObserver } from './roster-observer.js';
import { RosterController } from './roster.controller.js';
import { SiteRosterController } from './site-roster.controller.js';
import { ScreeningAppealsModule } from './screening-appeals.module.js';
import { SiteTeamDraftController, TeamDraftController, UserTeamDraftController } from './team-draft.controller.js';
import { UserRosterController } from './user-roster.controller.js';
import { StaffCapabilityGuard } from './staff-capability.guard.js';

@Module({
  imports: [
    IdentityModule,
    PlatformModule,
    ScreeningAppealsModule,
    GuildAdminModule,
    forwardRef(() => DiscordBotModule),
  ],
  controllers: [
    RosterController, SiteRosterController, UserRosterController,
    TeamDraftController, SiteTeamDraftController, UserTeamDraftController,
  ],
  providers: [RosterData, 
    {
      provide: RosterService,
      inject: [DB_READ, DB_WRITE, NotifyService],
      useFactory: (dbRead: Database, dbWrite: Database, notify: NotifyService) =>
        new RosterService(
          { dbRead, dbWrite },
          (entry) => recordAudit(dbWrite, entry),
          rosterSources({ dbRead, dbWrite }),
          createOsuUserFetcher(loadEnv()),
          async ({ user_id, discord_id, teamName, edition, language }) => {
            const site = loadEnv().FRONTEND_URL.replace(/\/+$/, '');
            await notify.enqueue({
              channel: `dm:${discord_id}`,
              edition_id: edition.id,
              user_id,
              template: 'team_invite',
              payload: {},
              vars: {
                teamName,
                editionName: edition.name,
                inviteUrl: `${site}/${language}/tournaments/${edition.tournament_id}/editions/${edition.id}/my-team`,
              },
            });
          },
        ),
    },
    {
      provide: TeamDraftService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) => new TeamDraftService(
        { dbRead, dbWrite },
        (entry) => recordAudit(dbWrite, entry),
        createTurnScheduler(createQueue(QUEUE_NAMES.rosterDraftTurn, loadEnv().REDIS_URL)),
        rosterSources({ dbRead, dbWrite }),
      ),
    },
    {
      provide: StaffPermissionService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new StaffPermissionService({ dbRead, dbWrite }),
    },
    {
      provide: EditionResolverService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new EditionResolverService({ dbRead, dbWrite }, editionSources(dbRead)),
    },
    DiscordRoleSyncService,
    RosterObserver,
    StaffCapabilityGuard,
  ],
  exports: [
    RosterService,
    StaffPermissionService,
    EditionResolverService,
    DiscordRoleSyncService,
    StaffCapabilityGuard,
    GuildAdminModule,
    // Re-export so StaffCapabilityGuard deps resolve in modules that only import RosterModule.
    forwardRef(() => DiscordBotModule),
  ],
})
export class RosterModule {}
