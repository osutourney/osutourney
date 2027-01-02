/** Messages of the bot in a server's channels, and how people show on Discord. */
const TIMEOUT_MS = 10_000;
const PROFILE_TTL_MS = 10 * 60_000;
const SNOWFLAKE = /^\d{1,32}$/;

export class DiscordMessageError extends Error {
  constructor(readonly status: number) {
    super(`discord_api_error:${status}`);
  }
}

export type DiscordProfile = { name: string; avatarUrl: string | null };

type DiscordUser = { id: string; username: string; global_name?: string | null; avatar?: string | null };

const profiles = new Map<string, { at: number; value: DiscordProfile }>();

export function createChannelMessages(token: string, fetchImpl: typeof fetch = fetch) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetchImpl(`https://discord.com/api/v10${path}`, {
      method,
      headers: { Authorization: `Bot ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new DiscordMessageError(response.status);
    return await response.json() as T;
  }

  /** `null` when Discord cannot say: a message never fails for a name or a picture. */
  async function profile(userId: string): Promise<DiscordProfile | null> {
    if (!token || (userId !== '@me' && !SNOWFLAKE.test(userId))) return null;
    const key = `${token.slice(-8)}:${userId}`;
    const cached = profiles.get(key);
    if (cached && Date.now() - cached.at < PROFILE_TTL_MS) return cached.value;
    try {
      const user = await request<DiscordUser>('GET', `/users/${userId}`);
      const value = {
        name: user.global_name || user.username,
        avatarUrl: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null,
      };
      profiles.set(key, { at: Date.now(), value });
      return value;
    } catch (error) {
      console.warn(JSON.stringify({
        service: 'discord', level: 'warn', message: 'profile not read', error: String(error),
      }));
      return null;
    }
  }

  return {
    profile,
    /** Edits `messageId` when it is still there, else posts. Only what `allowed_mentions` names is pinged. Returns the message id. */
    async post(message: {
      guildId: string; channelId: string; messageId?: string; content?: string; embeds: unknown[];
      components?: unknown[]; allowed_mentions?: { parse: []; roles?: string[]; users?: string[] };
    }) {
      if (!SNOWFLAKE.test(message.channelId)) throw new DiscordMessageError(404);
      // The id comes from staff: it must not reach a channel of another server.
      const channel = await request<{ guild_id?: string }>('GET', `/channels/${message.channelId}`);
      if (channel.guild_id !== message.guildId) throw new DiscordMessageError(403);
      const path = `/channels/${message.channelId}/messages`;
      const body = {
        content: message.content ?? '',
        embeds: message.embeds,
        components: message.components ?? [],
        // The role with the id of the server is everyone: never pinged, whoever wrote it.
        allowed_mentions: {
          ...message.allowed_mentions,
          parse: [],
          ...(message.allowed_mentions?.roles
            ? { roles: message.allowed_mentions.roles.filter((role) => role !== message.guildId) } : {}),
        },
      };
      if (message.messageId && SNOWFLAKE.test(message.messageId)) {
        try {
          return (await request<{ id: string }>('PATCH', `${path}/${message.messageId}`, body)).id;
        } catch (error) {
          // Deleted by hand: post it again.
          if (!(error instanceof DiscordMessageError) || error.status !== 404) throw error;
        }
      }
      return (await request<{ id: string }>('POST', path, body)).id;
    },
    /** The status of a refusal that will not change by asking again. */
    refusal(error: unknown): string | null {
      if (!(error instanceof DiscordMessageError)) return null;
      return error.status >= 400 && error.status < 500 && error.status !== 429 ? String(error.status) : null;
    },
  };
}
