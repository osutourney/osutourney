import type { CommunitySources } from '@osutourney/community';
import type { EventDiscordTargets } from '@osutourney/contracts/events';
import type { DiscordGuildService } from '@osutourney/discord-bot';

/** Where an event of the edition can be announced: nothing when it has no server. */
export class EventDiscordPicker {
  constructor(private readonly guilds: DiscordGuildService, private readonly sources: CommunitySources) {}

  async targets(editionId: number): Promise<EventDiscordTargets> {
    const guildId = await this.sources.guildOfEdition(editionId);
    if (!guildId) return { channels: [], roles: [] };
    const [channels, roles] = await Promise.all([this.guilds.channels(guildId), this.guilds.roles(guildId)]);
    const pick = (rows: Array<{ id: string; name: string }>) => rows.map(({ id, name }) => ({ id, name }));
    // The role named after the server's own id is @everyone.
    return { channels: pick(channels), roles: pick(roles).filter((role) => role.id !== guildId) };
  }
}
