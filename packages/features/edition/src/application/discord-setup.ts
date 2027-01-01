import type { AuditWriter } from '@osutourney/audit';
import { DomainError } from '@osutourney/domain-kit';
import type { EditionRepository } from '../domain/index.js';
import { asObject, mergeEditionSettings } from './shared.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import {
  discordChannelOverwrites, normalizeDiscordSetup,
  type DiscordSetupCategory, type DiscordSetupChannel, type DiscordSetupRole, type EditionDiscordSetup,
} from '@osutourney/rules/discord-setup';

export async function getDiscordSetup(repo: EditionRepository, id: number) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return asObject(readEditionSettings(row.edition.settings).discordSetup);
}

export async function patchDiscordSetup(
  repo: EditionRepository, audit: AuditWriter, id: number, setup: Record<string, unknown>, actor_id?: string,
) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return mergeEditionSettings(repo, audit, id, { discordSetup: setup }, actor_id);
}

export async function applyDiscordSetup(repo: EditionRepository, id: number, token: string) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const stored = await getDiscordSetup(repo, id);
  const guildId = row.tournament.guild_id as string | undefined;
  const errors: string[] = [];
  const output: Record<string, unknown> = {
    attempted: Boolean(token && guildId),
    categories: [],
    roles: [],
    channels: [],
    errors,
  };
  const setup: EditionDiscordSetup = normalizeDiscordSetup(stored);
  if (!token) errors.push('discord_bot_token_missing');
  if (!guildId) errors.push('edition_guild_missing');
  if (token && guildId) {
    const discord = discordClient(token, errors);
    const categoryIds = await applyCategories(discord, guildId, setup.categories ?? [], output.categories as unknown[]);
    const roleIds = await applyRoles(discord, guildId, setup.roles ?? [], errors, output.roles as unknown[]);
    await applyChannels(discord, guildId, setup.channels ?? [], categoryIds, roleIds, errors, output.channels as unknown[]);
    setup.status = errors.length ? 'needs_permissions' : 'applied';
    setup.appliedAt = new Date().toISOString();
    setup.lastError = errors.length ? errors.join('; ') : undefined;
    // Discord took a while: anything saved meanwhile must stay.
    await repo.mergeSettings(id, { discordSetup: { ...stored, ...setup, lastError: setup.lastError ?? null } });
  }
  const jobRun = await repo.recordDiscordSetupApply(id, { edition_id: id, guild_id: guildId, setup }, output);
  return { jobRun, output };
}

function isDiscordSnowflake(value: string): boolean {
  return /^\d{16,22}$/.test(value);
}

type DiscordClient = (label: string, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown) => Promise<{ id?: string } | null>;

/** Calls Discord and notes what failed: one refused entry must not stop the rest. */
function discordClient(token: string, errors: string[]): DiscordClient {
  return async (label, method, path, body) => {
    try {
      const response = await fetch(`https://discord.com/api/v10${path}`, {
        method,
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        errors.push(`${label}:${response.status}${detail ? `:${detail.slice(0, 120)}` : ''}`);
        return null;
      }
      return await response.json() as { id?: string };
    } catch (error) {
      errors.push(`${label}:${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };
}

/** Each applier writes the Discord ids back on the entries it creates. */
async function applyCategories(discord: DiscordClient, guildId: string, categories: DiscordSetupCategory[], created: unknown[]) {
  const ids = new Map<string, string>();
  for (const category of categories) {
    if (!category.discordCategoryId || !isDiscordSnowflake(category.discordCategoryId)) {
      const made = await discord('categories', 'POST', `/guilds/${guildId}/channels`, { name: category.name, type: 4 });
      if (!made?.id) continue;
      category.discordCategoryId = made.id;
      created.push(made);
    }
    ids.set(category.id, category.discordCategoryId);
  }
  return ids;
}

async function applyRoles(
  discord: DiscordClient, guildId: string, roles: DiscordSetupRole[], errors: string[], created: unknown[],
) {
  const ids = new Map<string, string>();
  for (const role of roles) {
    if (!role.enabled) continue;
    if (!role.discordRoleId) {
      if (role.mode === 'link') {
        errors.push(`roles:${role.key}:missing_link_id`);
        continue;
      }
      const made = await discord('roles', 'POST', `/guilds/${guildId}/roles`, {
        name: role.name, color: role.color, mentionable: false,
      });
      if (!made?.id) continue;
      role.discordRoleId = made.id;
      created.push(made);
    }
    ids.set(role.key, role.discordRoleId);
  }
  return ids;
}

async function applyChannels(
  discord: DiscordClient,
  guildId: string,
  channels: DiscordSetupChannel[],
  categoryIds: Map<string, string>,
  roleIds: Map<string, string>,
  errors: string[],
  created: unknown[],
) {
  const pending = channels.filter((channel) => channel.enabled);
  if (!pending.length) return;
  // The bot must stay able to post where everyone else is shut out.
  const bot = pending.some((channel) => channel.syncPermissions)
    ? (await discord('bot', 'GET', '/users/@me'))?.id
    : undefined;
  for (const channel of pending.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    const overwrites = channel.syncPermissions
      ? { permission_overwrites: discordChannelOverwrites(channel, roleIds, guildId, bot) }
      : {};
    if (channel.discordChannelId) {
      if (channel.syncPermissions) {
        await discord(`channels:${channel.key}`, 'PATCH', `/channels/${channel.discordChannelId}`, overwrites);
      }
      continue;
    }
    const parent = channel.categoryId
      ? categoryIds.get(channel.categoryId) ?? (isDiscordSnowflake(channel.categoryId) ? channel.categoryId : undefined)
      : undefined;
    if (channel.categoryId && !parent) {
      errors.push(`channels:${channel.key}:missing_category`);
      continue;
    }
    const made = await discord(`channels:${channel.key}`, 'POST', `/guilds/${guildId}/channels`, {
      name: channel.name,
      type: channel.channelKind === 'forum' ? 15 : 0,
      ...(parent ? { parent_id: parent } : {}),
      ...overwrites,
    });
    if (!made?.id) continue;
    channel.discordChannelId = made.id;
    created.push(made);
  }
}
