import { createLogger } from '@osutourney/observability';
import { createHash } from 'node:crypto';
import { isSafeDiscordId } from '@osutourney/rules/discord-setup';
import { StaleCache } from './stale-cache.js';

export type AccessibleGuildDto = {
  id: string;
  name: string;
  icon_url: string | null;
  owner: boolean;
  is_admin: boolean;
  is_staff: boolean;
  staff_pending: boolean;
  bot_in_guild: boolean;
};

export type DiscordUserGuild = {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
};

/** Requests wait on these calls: better an error than a page that hangs. */
const DISCORD_TIMEOUT_MS = 5_000;

const discordStatus = (error: unknown): number | null => {
  const match = /^discord_api_error:(\d+)$/.exec(error instanceof Error ? error.message : '');
  return match ? Number(match[1]) : null;
};

/** Every id that goes into a path passes here: one that could change the path is refused. */
function pathId(value: string): string {
  if (!isSafeDiscordId(value)) throw new Error('invalid_discord_id');
  return value;
}

const log = createLogger('discord-guild');

/** A write that did not happen and may work later: the caller should try again. */
export class DiscordUnavailableError extends Error {}

type DiscordRefusal = { discordCode?: number; discordDetail?: string };

/** Keeps the message `discordStatus` reads and carries the reason Discord gave, for the logs. */
class DiscordApiError extends Error {
  constructor(status: number, readonly refusal: DiscordRefusal) {
    super(`discord_api_error:${status}`);
  }
}

const DETAIL_LIMIT = 300;

async function readRefusal(response: Response): Promise<DiscordRefusal> {
  try {
    const body = await response.json() as { code?: unknown; message?: unknown; errors?: unknown };
    const detail = [body.message, body.errors && JSON.stringify(body.errors)].filter(Boolean).join(' ');
    return {
      discordCode: typeof body.code === 'number' ? body.code : undefined,
      discordDetail: detail.slice(0, DETAIL_LIMIT) || undefined,
    };
  } catch {
    // The body only helps diagnosis: a proxy's error page must not hide the status.
    return {};
  }
}

export class DiscordGuildService {
  /**
   * Guilds of a user, by a digest of their OAuth token. Every guarded dashboard request of a
   * guild admin asks for them and Discord allows about one call per second: without this each
   * request waits for Discord. An admin removed in Discord keeps access for one minute, or for
   * one more request when idle, five minutes at most.
   */
  private readonly guildsByToken = new StaleCache<DiscordUserGuild[]>({
    freshMs: 60_000,
    maxAgeMs: 5 * 60_000,
    invalidates: (error) => [401, 403].includes(discordStatus(error) ?? 0),
  });
  private readonly botGuilds = new StaleCache<boolean>({ freshMs: 60_000, maxAgeMs: 10 * 60_000 });

  /**
   * With `retryable`, a role write that Discord could not serve throws `DiscordUnavailableError`
   * instead of answering `false`: for queued work, which can run again.
   */
  constructor(private readonly token: string, private readonly options: { retryable?: boolean } = {}) {}

  async roles(guildId: string, q = '') {
    const rows = await this.get<Array<{ id: string; name: string }>>(`/guilds/${pathId(guildId)}/roles`);
    return this.search(rows, q);
  }

  /** Text and announcement channels; forums too when asked. */
  async channels(guildId: string, q = '', options: { forums?: boolean } = {}) {
    const rows = await this.get<Array<{ id: string; name?: string; type?: number }>>(`/guilds/${pathId(guildId)}/channels`);
    const filtered = rows.filter((row): row is { id: string; name: string; type?: number } =>
      Boolean(row.name) && (row.type === undefined || row.type === 0 || row.type === 5 || (options.forums === true && row.type === 15)));
    return this.search(filtered, q);
  }

  async categories(guildId: string, q = '') {
    const rows = await this.get<Array<{ id: string; name?: string; type?: number }>>(`/guilds/${pathId(guildId)}/channels`);
    const filtered = rows.filter((row): row is { id: string; name: string; type?: number } =>
      Boolean(row.name) && row.type === 4);
    return this.search(filtered, q);
  }

  async guild(guildId: string) {
    return this.get<Record<string, unknown>>(`/guilds/${pathId(guildId)}?with_counts=true`);
  }

  async botInGuild(guildId: string): Promise<boolean> {
    try {
      return await this.botGuilds.get(guildId, async () => {
        try {
          await this.guild(guildId);
          return true;
        } catch (error) {
          if ([403, 404].includes(discordStatus(error) ?? 0)) return false;
          throw error;
        }
      });
    } catch {
      return false;
    }
  }

  async searchMembers(guildId: string, query: string) {
    const q = query.trim();
    if (!q) return { total: 0, items: [] as Array<Record<string, unknown>> };
    const rows = await this.get<Array<Record<string, unknown>>>(
      `/guilds/${pathId(guildId)}/members/search?query=${encodeURIComponent(q)}&limit=25`,
    );
    const items = rows.map((row) => {
      const user = (row.user ?? {}) as Record<string, unknown>;
      const nick = typeof row.nick === 'string' ? row.nick : undefined;
      const username = typeof user.username === 'string' ? user.username : '';
      return {
        id: String(user.id ?? ''),
        username,
        discriminator: typeof user.discriminator === 'string' ? user.discriminator : '0',
        display_name: nick || username,
        avatar: typeof user.avatar === 'string' ? user.avatar : '',
        roles: Array.isArray(row.roles) ? row.roles : [],
        permissions: [],
      };
    });
    return { total: items.length, items };
  }

  /** Create a guild role; returns Discord role id or null on skip/failure. */
  async createRole(guildId: string, body: { name: string; color?: number; mentionable?: boolean }) {
    try {
      const created = await this.request<{ id?: string }>('POST', `/guilds/${pathId(guildId)}/roles`, body);
      return typeof created.id === 'string' ? created.id : null;
    } catch (error) {
      this.rethrowIfRetryable(error, 'POST');
      log.warn('discord.role_write_refused', { action: 'createRole', guildId, ...failure(error) });
      return null;
    }
  }

  async renameRole(guildId: string, roleId: string, name: string) {
    try {
      await this.request('PATCH', `/guilds/${pathId(guildId)}/roles/${pathId(roleId)}`, { name });
      return true;
    } catch (error) {
      this.rethrowIfRetryable(error, 'PATCH');
      log.warn('discord.role_write_refused', { action: 'renameRole', guildId, roleId, ...failure(error) });
      return false;
    }
  }

  async deleteRole(guildId: string, roleId: string) {
    try {
      await this.request('DELETE', `/guilds/${pathId(guildId)}/roles/${pathId(roleId)}`);
      return true;
    } catch (error) {
      this.rethrowIfRetryable(error, 'DELETE');
      log.warn('discord.role_write_refused', { action: 'deleteRole', guildId, roleId, ...failure(error) });
      return false;
    }
  }

  async addMemberRole(guildId: string, discordUserId: string, roleId: string) {
    try {
      await this.request('PUT', `/guilds/${pathId(guildId)}/members/${pathId(discordUserId)}/roles/${pathId(roleId)}`);
      return true;
    } catch (error) {
      this.rethrowIfRetryable(error, 'PUT');
      log.warn('discord.role_write_refused', { action: 'addMemberRole', guildId, roleId, ...failure(error) });
      return false;
    }
  }

  async removeMemberRole(guildId: string, discordUserId: string, roleId: string) {
    try {
      await this.request('DELETE', `/guilds/${pathId(guildId)}/members/${pathId(discordUserId)}/roles/${pathId(roleId)}`);
      return true;
    } catch (error) {
      this.rethrowIfRetryable(error, 'DELETE');
      log.warn('discord.role_write_refused', { action: 'removeMemberRole', guildId, roleId, ...failure(error) });
      return false;
    }
  }

  /** Guilds of the owner of a user OAuth token (cached, see `guildsByToken`). */
  async userGuilds(userAccessToken: string): Promise<DiscordUserGuild[]> {
    const key = createHash('sha256').update(userAccessToken).digest('hex');
    return this.guildsByToken.get(key, async () => {
      const response = await fetch('https://discord.com/api/v10/users/@me/guilds', {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`discord_api_error:${response.status}`);
      return response.json() as Promise<DiscordUserGuild[]>;
    });
  }

  private rethrowIfRetryable(error: unknown, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE') {
    if (!this.options.retryable || !this.token) return;
    const status = discordStatus(error);
    // A POST with no answer may have created the role: asking again could create a second one.
    const retry = status === null ? method !== 'POST' : status === 429 || status >= 500;
    if (retry) throw new DiscordUnavailableError(error instanceof Error ? error.message : String(error));
  }

  private search<T extends { name: string }>(rows: T[], q: string) {
    const normalized = q.trim().toLowerCase();
    return normalized ? rows.filter((row) => row.name.toLowerCase().includes(normalized)) : rows;
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  private async request<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!this.token) throw new Error('discord_bot_token_not_configured');
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: {
        Authorization: `Bot ${this.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
    });
    if (!response.ok) throw new DiscordApiError(response.status, await readRefusal(response));
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }
}

const failure = (error: unknown) => ({
  error: error instanceof Error ? error.message : String(error),
  ...(error instanceof DiscordApiError ? error.refusal : {}),
});

export function isDiscordAdminPermissions(permissions: string | number | bigint): boolean {
  try {
    const bits = BigInt(permissions);
    const ADMINISTRATOR = 1n << 3n;
    const MANAGE_GUILD = 1n << 5n;
    return (bits & ADMINISTRATOR) !== 0n || (bits & MANAGE_GUILD) !== 0n;
  } catch {
    return false;
  }
}

export function discordIconUrl(guildId: string, icon: string | null | undefined): string | null {
  if (!icon) return null;
  const ext = icon.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/icons/${pathId(guildId)}/${icon}.${ext}`;
}
