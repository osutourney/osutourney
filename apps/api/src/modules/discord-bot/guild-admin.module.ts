import { Module } from '@nestjs/common';
import { loadEnv } from '@osutourney/config';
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
      useFactory: () => new DiscordGuildService(loadEnv().DISCORD_BOT_TOKEN),
    },
    GuildAdminAccessService,
  ],
  exports: [DiscordGuildService, GuildAdminAccessService],
})
export class GuildAdminModule {}
