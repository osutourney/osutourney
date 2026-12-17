import { Module } from '@nestjs/common';
import { recordAudit } from '@osutourney/audit';
import type { Database } from '@osutourney/database';
import { NotifyService } from '@osutourney/notify';
import { ProductService } from '@osutourney/product';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { ProductController, UserProductController } from './product.controller.js';

@Module({
  imports: [IdentityModule, PlatformModule],
  controllers: [ProductController, UserProductController],
  providers: [{
    provide: ProductService,
    inject: [DB_READ, DB_WRITE, NotifyService],
    useFactory: (dbRead: Database, dbWrite: Database, notify: NotifyService) =>
      new ProductService(
        { dbRead, dbWrite },
        (entry) => recordAudit(dbWrite, entry),
        async ({ user_id, discord_id, edition_id, teamName, inviteUrl }) => {
          if (!discord_id) return;
          await notify.enqueue({
            channel: `dm:${discord_id}`,
            edition_id: edition_id ?? undefined,
            user_id,
            template: 'team_invite',
            payload: {},
            vars: {
              teamName,
              editionName: edition_id ?? 'Team sheet',
              verifyUrl: inviteUrl,
            },
          });
        },
      ),
  }],
})
export class ProductModule {}
