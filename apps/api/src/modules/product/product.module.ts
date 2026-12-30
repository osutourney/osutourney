import { productSources } from '@osutourney/wiring';
import { loadApiEnv } from '@osutourney/config';
import { Module } from '@nestjs/common';
import { recordAudit, recordOutboxEvent } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { createProductStore, ProductService, TeamAccessService } from '@osutourney/product';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { RosterModule } from '../roster/roster.module.js';
import { ProductController, UserProductController } from './product.controller.js';
import { TeamAccessGuard } from './team-access.guard.js';

@Module({
  imports: [IdentityModule, PlatformModule, RosterModule, GuildAdminModule],
  controllers: [ProductController, UserProductController],
  providers: [
    TeamAccessGuard,
    {
      provide: TeamAccessService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) => new TeamAccessService(createProductStore({ dbRead, dbWrite }), productSources),
    },
    {
      provide: ProductService,
      inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new ProductService(
          createProductStore({ dbRead, dbWrite }),
          (entry) => recordAudit(dbWrite, entry),
          (invite) => recordOutboxEvent(dbWrite, {
            aggregateType: 'user', aggregateId: String(invite.user_id), type: 'product.workspace_invited', payload: invite,
          }),
          loadApiEnv().FRONTEND_URL,
          productSources,
        ),
    },
  ],
})
export class ProductModule {}
