/** The events of a Discord server (`/guilds/{id}/scheduled-events`), as external events. */
export type ScheduledEventData = {
  name: string;
  description: string;
  startsAt: Date;
  endsAt: Date;
  location: string;
};

const SCHEDULED = 1;
const ACTIVE = 2;
const COMPLETED = 3;
const CANCELLED = 4;
const EXTERNAL = 3;
const GUILD_ONLY = 2;
const TIMEOUT_MS = 10_000;

export class DiscordEventError extends Error {
  constructor(readonly status: number) {
    super(`discord_api_error:${status}`);
  }
}

export function createScheduledEvents(token: string, fetchImpl: typeof fetch = fetch) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetchImpl(`https://discord.com/api/v10${path}`, {
      method,
      headers: { Authorization: `Bot ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new DiscordEventError(response.status);
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  const collection = (guildId: string) => `/guilds/${guildId}/scheduled-events`;
  const one = (guildId: string, eventId: string) => `${collection(guildId)}/${eventId}`;
  /** Discord refuses a start in the past, so a running event keeps the one it has. */
  const body = (data: ScheduledEventData) => ({
    name: data.name,
    description: data.description,
    ...(data.startsAt.getTime() > Date.now() ? { scheduled_start_time: data.startsAt.toISOString() } : {}),
    scheduled_end_time: data.endsAt.toISOString(),
    entity_metadata: { location: data.location },
  });
  const missing = (error: unknown) => error instanceof DiscordEventError && error.status === 404;

  return {
    /** Posts in a channel of that server; only the given role is mentioned. */
    async announce(guildId: string, channelId: string, message: Record<string, unknown>, roleId: string | null): Promise<void> {
      // The id comes from staff: it must not reach a channel of another server.
      const channel = await request<{ guild_id?: string }>('GET', `/channels/${channelId}`);
      if (channel.guild_id !== guildId) throw new DiscordEventError(403);
      // The role with the id of the server is everyone.
      const role = roleId === guildId ? null : roleId;
      await request('POST', `/channels/${channelId}/messages`, {
        content: [role ? `<@&${role}>` : '', typeof message.content === 'string' ? message.content : '']
          .filter(Boolean).join(' ').slice(0, 2000),
        embeds: message.embeds ?? [],
        allowed_mentions: { parse: [], roles: role ? [role] : [] },
      });
    },
    async create(guildId: string, data: ScheduledEventData): Promise<string> {
      const created = await request<{ id: string }>('POST', collection(guildId), {
        ...body(data), entity_type: EXTERNAL, privacy_level: GUILD_ONLY,
      });
      return created.id;
    },
    async update(guildId: string, eventId: string, data: ScheduledEventData): Promise<'ok' | 'missing'> {
      try {
        await request('PATCH', one(guildId, eventId), body(data));
        return 'ok';
      } catch (error) {
        if (missing(error)) return 'missing';
        throw error;
      }
    },
    /** An event that happened ends as completed; one that will not, as cancelled. */
    async close(guildId: string, eventId: string, outcome: 'done' | 'cancelled'): Promise<void> {
      try {
        const { status } = await request<{ status: number }>('GET', one(guildId, eventId));
        const set = (next: number) => request('PATCH', one(guildId, eventId), { status: next });
        if (status === ACTIVE) await set(COMPLETED);
        else if (status === SCHEDULED && outcome === 'cancelled') await set(CANCELLED);
        else if (status === SCHEDULED) {
          await set(ACTIVE);
          await set(COMPLETED);
        }
      } catch (error) {
        if (!missing(error)) throw error;
      }
    },
  };
}
