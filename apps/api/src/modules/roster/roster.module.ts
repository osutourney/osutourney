import { Module, forwardRef } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import {
  createOsuUserFetcher,
  EditionResolverService,
  RosterService,
  StaffPermissionService,
} from '@osutourney/roster';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { DiscordBotModule } from '../discord-bot/discord-bot.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { DiscordRoleSyncService } from './discord-role-sync.service.js';
import { RosterController } from './roster.controller.js';
import { SiteRosterController } from './site-roster.controller.js';
import { ScreeningAppealsModule } from './screening-appeals.module.js';
import { UserRosterController } from './user-roster.controller.js';
import { StaffCapabilityGuard } from './staff-capability.guard.js';

@Module({
  imports: [
    IdentityModule,
    ScreeningAppealsModule,
    GuildAdminModule,
    forwardRef(() => DiscordBotModule),
  ],
  controllers: [RosterController, SiteRosterController, UserRosterController],
  providers: [
    {
      provide: RosterService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new RosterService(
          { dbRead, dbWrite },
          (entry) => recordAudit(dbWrite, entry),
          createOsuUserFetcher(),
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
        new EditionResolverService({ dbRead, dbWrite }),
    },
    DiscordRoleSyncService,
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
