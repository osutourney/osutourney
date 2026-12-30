import { Module } from '@nestjs/common';
import { loadApiEnv } from '@osutourney/config';
import { DiscordGuildService } from '@osutourney/discord-bot';
import { GuildAdminAccessService } from './guild-admin-access.service.js';

/**
 * Shared Discord guild-admin checks without importing IdentityModule
 * (avoids Nest circular DI with auth ↔ discord ↔ roster).
 */
@Module({
  providers: [
    {
      provide: DiscordGuildService,
      useFactory: () => new DiscordGuildService(loadApiEnv().DISCORD_BOT_TOKEN),
    },
    GuildAdminAccessService,
  ],
  exports: [DiscordGuildService, GuildAdminAccessService],
})
export class GuildAdminModule {}
