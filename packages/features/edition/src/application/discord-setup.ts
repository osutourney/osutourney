import type { AuditWriter } from '@osutourney/audit';
import { DomainError } from '@osutourney/domain-kit';
import type { EditionRepository } from '../domain/index.js';
import { asObject, mergeEditionSettings } from './shared.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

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
  const setup = { ...await getDiscordSetup(repo, id) };
  const guildId = row.tournament.guild_id as string | undefined;
  const errors: string[] = [];
  const output: Record<string, unknown> = {
    attempted: Boolean(token && guildId),
    categories: [],
    roles: [],
    channels: [],
    errors,
  };
  if (!token) errors.push('discord_bot_token_missing');
  if (!guildId) errors.push('edition_guild_missing');
  if (token && guildId) {
    const categories = await applyDiscordSetupCategories(token, guildId, setup.categories, errors);
    setup.categories = categories.next;
    output.categories = categories.created;
    const categoryDiscordIds = categories.discordByLocalId;
    const roles = await applyDiscordSetupRoles(token, guildId, setup.roles, errors);
    setup.roles = roles.next;
    output.roles = roles.created;
    const channels = await applyDiscordSetupChannels(
      token,
      guildId,
      setup.channels,
      categoryDiscordIds,
      errors,
    );
    setup.channels = channels.next;
    output.channels = channels.created;
    setup.status = errors.length ? 'needs_permissions' : 'applied';
    setup.appliedAt = new Date().toISOString();
    if (errors.length) setup.lastError = errors.join('; ');
    else delete setup.lastError;
    // Discord took a while: anything saved meanwhile must stay.
    await repo.mergeSettings(id, { discordSetup: setup });
  }
  const jobRun = await repo.recordDiscordSetupApply(id, { edition_id: id, guild_id: guildId, setup }, output);
  return { jobRun, output };
}

function isDiscordSnowflake(value: string): boolean {
  return /^\d{16,22}$/.test(value);
}

async function applyDiscordSetupCategories(
  token: string,
  guildId: string,
  configured: unknown,
  errors: string[],
) {
  if (!Array.isArray(configured)) {
    return { next: [] as Record<string, unknown>[], created: [] as unknown[], discordByLocalId: new Map<string, string>() };
  }
  const next: Record<string, unknown>[] = [];
  const created: unknown[] = [];
  const discordByLocalId = new Map<string, string>();
  for (const entry of configured) {
    const category = asObject(entry);
    const localId = String(category.id ?? category.key ?? '');
    const existingId = typeof category.discordCategoryId === 'string' ? category.discordCategoryId.trim() : '';
    if (existingId && isDiscordSnowflake(existingId)) {
      if (localId) discordByLocalId.set(localId, existingId);
      next.push(category);
      continue;
    }
    const body = {
      name: String(category.name ?? (localId || 'edition')),
      type: 4,
    };
    try {
      const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        method: 'POST',
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        errors.push(`categories:${response.status}${detail ? `:${detail.slice(0, 120)}` : ''}`);
        next.push(category);
        continue;
      }
      const json = await response.json() as { id?: string };
      const withId = { ...category, discordCategoryId: json.id };
      if (localId && json.id) discordByLocalId.set(localId, json.id);
      next.push(withId);
      created.push(json);
    } catch (error) {
      errors.push(`categories:${error instanceof Error ? error.message : String(error)}`);
      next.push(category);
    }
  }
  return { next, created, discordByLocalId };
}

async function applyDiscordSetupRoles(
  token: string,
  guildId: string,
  configured: unknown,
  errors: string[],
) {
  if (!Array.isArray(configured)) return { next: [], created: [] as unknown[] };
  const next: Record<string, unknown>[] = [];
  const created: unknown[] = [];
  for (const entry of configured) {
    const role = asObject(typeof entry === 'string' ? { name: entry, key: entry } : entry);
    if (role.enabled === false) {
      next.push(role);
      continue;
    }
    const mode = role.mode === 'link' ? 'link' : 'create';
    const existingId = typeof role.discordRoleId === 'string' ? role.discordRoleId.trim() : '';
    if (mode === 'link') {
      if (!existingId) errors.push(`roles:${String(role.key ?? role.name)}:missing_link_id`);
      next.push(role);
      continue;
    }
    if (existingId) {
      next.push(role);
      continue;
    }
    const body = {
      name: String(role.name ?? role.key ?? 'role'),
      color: typeof role.color === 'number' ? role.color : 0,
      mentionable: false,
    };
    try {
      const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/roles`, {
        method: 'POST',
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        errors.push(`roles:${response.status}`);
        next.push(role);
        continue;
      }
      const json = await response.json() as { id?: string };
      const withId = { ...role, mode: 'create', discordRoleId: json.id };
      next.push(withId);
      created.push(json);
    } catch (error) {
      errors.push(`roles:${error instanceof Error ? error.message : String(error)}`);
      next.push(role);
    }
  }
  return { next, created };
}

async function applyDiscordSetupChannels(
  token: string,
  guildId: string,
  configured: unknown,
  categoryDiscordIds: Map<string, string>,
  errors: string[],
) {
  if (!Array.isArray(configured)) return { next: [], created: [] as unknown[] };
  const next: Record<string, unknown>[] = [];
  const created: unknown[] = [];
  for (const entry of configured) {
    const channel = asObject(typeof entry === 'string' ? { name: entry, key: entry } : entry);
    if (channel.enabled === false) {
      next.push(channel);
      continue;
    }
    const existingId = typeof channel.discordChannelId === 'string' ? channel.discordChannelId.trim() : '';
    if (existingId) {
      next.push(channel);
      continue;
    }
    const kind = channel.channelKind === 'forum' ? 15 : 0;
    const body: Record<string, unknown> = {
      name: String(channel.name ?? channel.key ?? 'channel'),
      type: kind,
    };
    const rawParent = typeof channel.categoryId === 'string' ? channel.categoryId.trim() : '';
    const parentId = rawParent
      ? (categoryDiscordIds.get(rawParent)
        ?? (isDiscordSnowflake(rawParent) ? rawParent : undefined))
      : undefined;
    if (rawParent && !parentId) {
      errors.push(`channels:${String(channel.key ?? channel.name)}:missing_category`);
      next.push(channel);
      continue;
    }
    if (parentId) body.parent_id = parentId;
    try {
      const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
        method: 'POST',
        headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        errors.push(`channels:${response.status}${detail ? `:${detail.slice(0, 120)}` : ''}`);
        next.push(channel);
        continue;
      }
      const json = await response.json() as { id?: string };
      const withId = { ...channel, discordChannelId: json.id };
      next.push(withId);
      created.push(json);
    } catch (error) {
      errors.push(`channels:${error instanceof Error ? error.message : String(error)}`);
      next.push(channel);
    }
  }
  return { next, created };
}
