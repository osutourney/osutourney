import { createHash } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { loadApiEnv } from '@osutourney/config';
import { registerDiscordApplicationCommands, toDiscordRegistrationPayloads } from '@osutourney/discord-bot';
import { createRedisConnection } from '@osutourney/queue';

const LOCK_KEY = 'discord:commands:sync-lock';
const HASH_KEY = 'discord:commands:catalog-hash';
const LOCK_TTL_SEC = 120;

function parseGuildIds(raw: string): string[] {
  return raw.split(',').map((part) => part.trim()).filter(Boolean);
}

@Injectable()
export class DiscordCommandSyncService implements OnModuleInit {
  private readonly log = new Logger(DiscordCommandSyncService.name);

  async onModuleInit(): Promise<void> {
    const env = loadApiEnv();
    if (!env.DISCORD_SYNC_COMMANDS_ON_START) return;
    const token = env.DISCORD_BOT_TOKEN.trim();
    const applicationId = env.DISCORD_CLIENT_ID.trim();
    if (!token || !applicationId) return;

    const commands = toDiscordRegistrationPayloads();
    const hash = createHash('sha256').update(JSON.stringify(commands)).digest('hex');

    const redis = createRedisConnection(env.REDIS_URL);
    try {
      const acquired = await redis.set(LOCK_KEY, '1', 'EX', LOCK_TTL_SEC, 'NX');
      if (acquired !== 'OK') {
        this.log.log('Discord command sync skipped (another API replica holds the lock)');
        return;
      }
      const previous = await redis.get(HASH_KEY);
      if (previous === hash) {
        this.log.log('Discord slash catalog unchanged; skipping registration');
        return;
      }

      const globalResult = await registerDiscordApplicationCommands({
        botToken: token,
        applicationId,
        commands,
      });
      this.log.log(`Registered ${globalResult.count} global Discord slash commands`);

      for (const guildId of parseGuildIds(env.DISCORD_COMMANDS_GUILD_IDS)) {
        const guildResult = await registerDiscordApplicationCommands({
          botToken: token,
          applicationId,
          guildId,
          commands,
        });
        this.log.log(`Registered ${guildResult.count} guild commands for ${guildId}`);
      }

      await redis.set(HASH_KEY, hash);
    } catch (error) {
      this.log.error(
        'Discord command auto-sync failed (manual POST /bot-commands/registration still works)',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      await redis.quit().catch(() => undefined);
    }
  }
}