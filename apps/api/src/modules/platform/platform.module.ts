import { readTournament } from '@osutourney/tournament';
import { PlatformData } from './platform-data.js';
import { EditionGates } from './edition-gates.js';
import { billingDirectory } from './billing-directory.js';
import { findUserIdByDiscordId } from '@osutourney/identity';
import { readEditionWithTournament } from '@osutourney/edition';
import { readGuildTournamentSettings } from '@osutourney/tournament';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BillingService, createBillingStore } from '@osutourney/billing';
import { loadEnv } from '@osutourney/config';
import { ContributorService } from '@osutourney/contributor';
import { parseUserId } from '@osutourney/contracts/ids';
import type { Database } from '@osutourney/database';
import { NotifyService, createNotificationStore } from '@osutourney/notify';
import { createAuditWriter } from '@osutourney/audit';
import { OperationsService, TicketService, createOperationsStore, createTicketStore } from '@osutourney/operations';
import { createQueue } from '@osutourney/queue';
import { createStagingAccessStore, StagingAccessService } from '@osutourney/staging-access';
import { DB_READ, DB_WRITE } from '../data.module.js';
import { GuildAdminModule } from '../discord-bot/guild-admin.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import {
  DashboardBillingController, DashboardContributorController, DashboardOpsController, DashboardTicketsController,
  NotificationController,
  OperationsController, PaddleWebhookController, PlatformMemberGuard, PlatformRoleGuard,
  SiteContributorController, StagingAccessController, StagingAccessGuard, UserBillingController,
} from './platform.controller.js';

const env = loadEnv();

@Module({
  imports: [IdentityModule, GuildAdminModule],
  controllers: [
    UserBillingController, DashboardBillingController, PaddleWebhookController, NotificationController,
    OperationsController, DashboardOpsController, StagingAccessController, DashboardContributorController,
    SiteContributorController, DashboardTicketsController,
  ],
  providers: [PlatformData, EditionGates, 
    {
      provide: NotifyService, inject: [DB_READ, DB_WRITE],
      useFactory: (dbRead: Database, dbWrite: Database) =>
        new NotifyService(
          createNotificationStore({ dbRead, dbWrite }), createQueue('notify.deliver', env.REDIS_URL), {
            ofEdition: async (id) => (await readEditionWithTournament(dbRead, id, readTournament))?.tournamentSettings,
            ofGuild: (guildId) => readGuildTournamentSettings(dbRead, guildId),
          },
        ),
    },
    {
      provide: BillingService, inject: [DB_READ, DB_WRITE, NotifyService],
      useFactory: (dbRead: Database, dbWrite: Database, notify: NotifyService) => new BillingService(
        createBillingStore({ dbRead, dbWrite }),
        {
          PADDLE_API_KEY: env.PADDLE_API_KEY,
          PADDLE_WEBHOOK_SECRET: env.PADDLE_WEBHOOK_SECRET,
          allowUnsignedWebhooks: env.NODE_ENV !== 'production',
          PADDLE_CLIENT_TOKEN: env.PADDLE_CLIENT_TOKEN,
          PADDLE_API_URL: env.PADDLE_API_URL,
          FRONTEND_URL: env.FRONTEND_URL,
          BILLING_PRICE_DONATION: env.BILLING_PRICE_DONATION,
          BILLING_PRICE_GUILD_PRO: env.BILLING_PRICE_GUILD_PRO,
          BILLING_PRICE_GUILD_PRO_3M: env.BILLING_PRICE_GUILD_PRO_3M,
          BILLING_PRICE_GUILD_PRO_6M: env.BILLING_PRICE_GUILD_PRO_6M,
          BILLING_PRICE_GUILD_PRO_12M: env.BILLING_PRICE_GUILD_PRO_12M,
          BANCHO_MAX_CONCURRENT_LOBBIES: env.BANCHO_MAX_CONCURRENT_LOBBIES,
        },
        billingDirectory(dbRead),
        async ({ user_id, discord_id, template, guild_id, expiresAt, graceUntil }) => {
          if (!discord_id) return;
          await notify.enqueue({
            channel: `dm:${discord_id}`,
            user_id: parseUserId(user_id) ?? undefined,
            template,
            payload: {},
            vars: { guild_id, expiresAt, graceUntil },
          });
        },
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
    OperationsService, PlatformMemberGuard, PlatformRoleGuard,
  ],
})
export class PlatformModule {}
