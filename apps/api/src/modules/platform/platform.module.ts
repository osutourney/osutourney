import { listTournamentNames } from '@osutourney/tournament';
import { PlatformData } from './platform-data.js';
import { EditionGates } from './edition-gates.js';
import { billingDirectory } from './billing-directory.js';
import { createNotifyService } from '@osutourney/wiring';
import { findUserIdByDiscordId } from '@osutourney/identity';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BillingService, createBillingStore, createPerkStore, PerkService } from '@osutourney/billing';
import { loadApiEnv } from '@osutourney/config';
import { ContributorService } from '@osutourney/contributor';
import type { Database } from '@osutourney/database';
import { NotifyService } from '@osutourney/notify';
import { createAuditWriter } from '@osutourney/audit';
import { OperationsService, TicketService, createOperationsStore, createTicketStore } from '@osutourney/operations';
import { createQueue } from '@osutourney/queue';
import { createStagingAccessStore, StagingAccessService } from '@osutourney/staging-access';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import {
  DashboardContributorController, DashboardOpsController, DashboardTicketsController,
  NotificationController,
  OperationsController, PaddleWebhookController, BillingOpsController, PlatformMemberGuard, PlatformRoleGuard,
  SiteContributorController, StagingAccessController, StagingAccessGuard,
} from './platform.controller.js';

const env = loadApiEnv();

@Module({
  imports: [IdentityModule, GuildAdminModule],
  controllers: [
    BillingOpsController, PaddleWebhookController, NotificationController,
    OperationsController, DashboardOpsController, StagingAccessController, DashboardContributorController,
    SiteContributorController, DashboardTicketsController,
  ],
  providers: [PlatformData, EditionGates, 
    {
      provide: NotifyService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        createNotifyService({ dbRead, dbWrite }, createQueue('notify.deliver', env.REDIS_URL)),
    },
    {
      provide: PerkService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new PerkService(
          createPerkStore({ dbRead, dbWrite }), createAuditWriter(dbWrite),
          (ids) => listTournamentNames(dbRead, ids),
        ),
    },
    {
      provide: BillingService, inject: [DB_READ, DB_WRITE, PerkService],
      useFactory: (dbRead: Database, dbWrite: Database, perks: PerkService) => new BillingService(
        createBillingStore({ dbRead, dbWrite }),
        {
          PADDLE_API_KEY: env.PADDLE_API_KEY,
          PADDLE_WEBHOOK_SECRET: env.PADDLE_WEBHOOK_SECRET,
          allowUnsignedWebhooks: env.NODE_ENV !== 'production',
          PADDLE_CLIENT_TOKEN: env.PADDLE_CLIENT_TOKEN,
          PADDLE_API_URL: env.PADDLE_API_URL,
          FRONTEND_URL: env.FRONTEND_URL,
          BILLING_PRICE_EDITION_1: env.BILLING_PRICE_EDITION_1,
          BILLING_PRICE_EDITION_3: env.BILLING_PRICE_EDITION_3,
          BILLING_PRICE_EDITION_10: env.BILLING_PRICE_EDITION_10,
          BANCHO_MAX_CONCURRENT_LOBBIES: env.BANCHO_MAX_CONCURRENT_LOBBIES,
        },
        billingDirectory(dbRead),
        fetch,
        () => new Date(),
        (tournamentId) => perks.effectsFor(tournamentId),
      ),
    },
    {
      provide: OperationsService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new OperationsService(createOperationsStore({ dbRead, dbWrite }), createAuditWriter(dbWrite)),
    },
    {
      provide: TicketService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new TicketService(createTicketStore({ dbRead, dbWrite }), createAuditWriter(dbWrite)),
    },
    {
      provide: StagingAccessService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new StagingAccessService(
          createStagingAccessStore({ dbRead, dbWrite }), env.STAGING_ACCESS_ENABLED, createAuditWriter(dbWrite),
          (discordId) => findUserIdByDiscordId(dbRead, discordId),
        ),
    },
    {
      provide: ContributorService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new ContributorService({ dbRead, dbWrite }, createAuditWriter(dbWrite)),
    },
    PlatformMemberGuard,
    PlatformRoleGuard,
    StagingAccessGuard,
    { provide: APP_GUARD, useClass: StagingAccessGuard },
  ],
  exports: [EditionGates, 
    StagingAccessService, StagingAccessGuard, NotifyService, BillingService,
    OperationsService, PlatformMemberGuard, PlatformRoleGuard, PerkService,
  ],
})
export class PlatformModule {}
