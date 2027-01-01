import type { AuditWriter } from '@osutourney/audit';
import { DomainError } from '@osutourney/domain-kit';
import type { DiscordProvisioner } from '../domain/discord-provisioner.js';
import type { EditionRepository } from '../domain/index.js';
import { asObject, mergeEditionSettings } from './shared.js';
import { checkSetup, loadGuild, rolesAboveBot, setupIds, type Guild, type SetupKind } from './discord-guild.js';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import {
  discordChannelOverwrites, isSafeDiscordId, normalizeDiscordSetup,
  type DiscordSetupCategory, type DiscordSetupChannel, type DiscordSetupRole, type EditionDiscordSetup,
} from '@osutourney/rules/discord-setup';

export async function getDiscordSetup(repo: EditionRepository, id: number) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  return asObject(readEditionSettings(row.edition.settings).discordSetup);
}

const invalid = (errors: string[]) => DomainError.invalid(`discord_setup_invalid:${errors.join(',')}`);

/** `discord` is `null` when the platform has no bot token. */
export async function patchDiscordSetup(
  repo: EditionRepository, audit: AuditWriter, id: number, setup: Record<string, unknown>,
  discord: DiscordProvisioner | null, actor_id?: string,
) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const saved = setupIds(normalizeDiscordSetup(asObject(readEditionSettings(row.edition.settings).discordSetup)));
  const next = normalizeDiscordSetup(setup);
  const ids = setupIds(next);
  const added = [...ids].some(([key, value]) => saved.get(key) !== value);
  if (ids.size) {
    const guildId = row.tournament.guild_id as string | undefined;
    const guild = discord && guildId ? await loadGuild(discord, guildId) : null;
    if (guild) {
      const { errors } = checkSetup(next, saved, guild);
      if (errors.length) throw invalid(errors);
    } else if (added) {
      // Nothing unchecked is ever stored: the bot acts on these ids.
      throw invalid([uncheckedReason(Boolean(guildId), Boolean(discord))]);
    }
  }
  // The checked version of what was sent, and only of that.
  const checked = Object.fromEntries((['categories', 'roles', 'channels'] as const)
    .filter((key) => key in setup).map((key) => [key, next[key]]));
  return mergeEditionSettings(repo, audit, id, { discordSetup: { ...setup, ...checked } }, actor_id);
}

/** `discord` is `null` when the platform has no bot token. */
export async function applyDiscordSetup(repo: EditionRepository, id: number, discord: DiscordProvisioner | null) {
  const row = await repo.get(id);
  if (!row) throw DomainError.notFound('Edition not found');
  const guildId = row.tournament.guild_id as string | undefined;
  const errors: string[] = [];
  const output: Record<string, unknown> = {
    attempted: Boolean(discord && guildId),
    categories: [],
    roles: [],
    channels: [],
    errors,
  };
  const setup: EditionDiscordSetup = normalizeDiscordSetup(await getDiscordSetup(repo, id));
  if (!discord) errors.push('discord_bot_token_missing');
  if (!guildId) errors.push('edition_guild_missing');
  const guild = discord && guildId ? await loadGuild(discord, guildId) : null;
  if (discord && guildId && !guild) errors.push('discord_unreachable');
  if (discord && guild) {
    const { errors: refused, forgotten } = checkSetup(setup, setupIds(setup), guild);
    errors.push(...refused);
    if (!refused.length) {
      const record = recorder(repo, id, setup, forgotten);
      const run: Run = { call: noting(discord, errors), guild, errors, record };
      const categoryIds = await applyCategories(run, setup.categories ?? [], output.categories as unknown[]);
      const roleIds = await applyRoles(run, setup.roles ?? [], output.roles as unknown[]);
      const botId = await botUserId(run);
      if (botId) errors.push(...await rolesAboveBot(discord, guild, setup, botId));
      // Without its own overwrite the bot, which is no administrator, would lock itself out.
      if (botId) await applyChannels(run, setup.channels ?? [], categoryIds, roleIds, botId, output.channels as unknown[]);
    }
    setup.status = errors.length ? 'needs_permissions' : 'applied';
    setup.appliedAt = new Date().toISOString();
    setup.lastError = errors.length ? errors.join('; ') : undefined;
    // Ids are already saved: only the outcome is left, over whatever was saved meanwhile.
    await repo.mergeSettings(id, { discordSetup: {
      ...await getDiscordSetup(repo, id),
      status: setup.status, appliedAt: setup.appliedAt, lastError: setup.lastError ?? null,
    } });
  }
  const jobRun = await repo.recordDiscordSetupApply(id, { edition_id: id, guild_id: guildId, setup }, output);
  return { jobRun, output };
}

type RecordId = (kind: SetupKind, key: string, discordId: string) => Promise<void>;

/**
 * Saves each id as soon as Discord gives it, so a request cut halfway does not create everything
 * twice next time. It writes over the latest stored setup, keeping what the host saved meanwhile.
 */
function recorder(repo: EditionRepository, id: number, setup: EditionDiscordSetup, forgotten: string[]): RecordId {
  const changes = new Map<string, string | undefined>(forgotten.map((key) => [key, undefined]));
  return async (kind, key, discordId) => {
    changes.set(`${kind}:${key}`, discordId);
    const stored = await getDiscordSetup(repo, id);
    const latest = Object.keys(stored).length ? normalizeDiscordSetup(stored) : structuredClone(setup);
    const write = <T extends { mode?: 'create' | 'link' }>(entry: T, change: string, field: keyof T) => {
      if (!changes.has(change)) return;
      const value = changes.get(change);
      entry[field] = value as T[keyof T];
      if (value) entry.mode = 'create';
    };
    for (const row of latest.categories ?? []) write(row, `category:${row.id}`, 'discordCategoryId');
    for (const row of latest.roles ?? []) write(row, `role:${row.key}`, 'discordRoleId');
    for (const row of latest.channels ?? []) write(row, `channel:${row.key}`, 'discordChannelId');
    await repo.mergeSettings(id, { discordSetup: { ...stored, ...latest } });
  };
}

type NotingCall = (label: string, ...request: Parameters<DiscordProvisioner>) => Promise<{ id?: string } | null>;
type Run = { call: NotingCall; guild: Guild; errors: string[]; record: RecordId };

/** Notes what failed: one refused entry must not stop the rest. */
function noting(discord: DiscordProvisioner, errors: string[]): NotingCall {
  return async (label, ...request) => {
    const answer = await discord(...request);
    if (answer.ok) return answer.data as { id?: string };
    errors.push(`${label}:${answer.error}`);
    return null;
  };
}

/** Creates one entry and saves its id; `null` when Discord refused. */
async function create(
  run: Run, label: string, kind: SetupKind, key: string, path: string, body: unknown, created: unknown[],
) {
  const made = await run.call(label, 'POST', path, body);
  if (!made?.id || !isSafeDiscordId(made.id)) return null;
  await run.record(kind, key, made.id);
  created.push(made);
  return made.id;
}

/** Each applier writes the Discord ids back on the entries it creates. */
async function applyCategories(run: Run, categories: DiscordSetupCategory[], created: unknown[]) {
  const ids = new Map<string, string>();
  for (const category of categories) {
    if (!category.discordCategoryId) {
      const made = await create(run, 'categories', 'category', category.id,
        `/guilds/${run.guild.id}/channels`, { name: category.name, type: 4 }, created);
      if (!made) continue;
      category.discordCategoryId = made;
      category.mode = 'create';
    } else if (category.mode === 'create' && run.guild.channels.get(category.discordCategoryId)?.name !== category.name) {
      await run.call(`categories:${category.id}`, 'PATCH', `/channels/${category.discordCategoryId}`, { name: category.name });
    }
    ids.set(category.id, category.discordCategoryId);
  }
  return ids;
}

async function applyRoles(run: Run, roles: DiscordSetupRole[], created: unknown[]) {
  const ids = new Map<string, string>();
  for (const role of roles) {
    if (!role.enabled) continue;
    if (!role.discordRoleId) {
      if (role.mode === 'link') {
        run.errors.push(`roles:${role.key}:missing_link_id`);
        continue;
      }
      const made = await create(run, 'roles', 'role', role.key,
        `/guilds/${run.guild.id}/roles`, { name: role.name, color: role.color, mentionable: false }, created);
      if (!made) continue;
      role.discordRoleId = made;
    } else if (role.mode !== 'link') {
      const live = run.guild.roles.get(role.discordRoleId);
      if (live && (live.name !== role.name || live.color !== role.color)) {
        await run.call(`roles:${role.key}`, 'PATCH', `/guilds/${run.guild.id}/roles/${role.discordRoleId}`,
          { name: role.name, color: role.color });
      }
    }
    ids.set(role.key, role.discordRoleId);
  }
  return ids;
}

async function botUserId(run: Run) {
  const id = (await run.call('bot', 'GET', '/users/@me'))?.id;
  return isSafeDiscordId(id) ? id : undefined;
}

/** Discord stores text channel names in lower case with dashes. */
const slug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');

async function applyChannels(
  run: Run,
  channels: DiscordSetupChannel[],
  categoryIds: Map<string, string>,
  roleIds: Map<string, string>,
  bot: string,
  created: unknown[],
) {
  const pending = channels.filter((channel) => channel.enabled).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const channel of pending) {
    const label = `channels:${channel.key}`;
    // The bot must stay able to post where everyone else is shut out.
    const overwrites = channel.syncPermissions
      ? { permission_overwrites: discordChannelOverwrites(channel, roleIds, run.guild.id, bot) }
      : {};
    const parent = channel.categoryId
      ? categoryIds.get(channel.categoryId) ?? (run.guild.channels.has(channel.categoryId) ? channel.categoryId : undefined)
      : undefined;
    const live = channel.discordChannelId ? run.guild.channels.get(channel.discordChannelId) : undefined;
    if (channel.discordChannelId) {
      const kept = channel.mode === 'create' && live ? {
        ...(slug(live.name) !== slug(channel.name) ? { name: channel.name } : {}),
        ...(parent && live.parent_id !== parent ? { parent_id: parent } : {}),
      } : {};
      const change = { ...kept, ...overwrites };
      if (Object.keys(change).length) await run.call(label, 'PATCH', `/channels/${channel.discordChannelId}`, change);
      continue;
    }
    if (channel.categoryId && !parent) {
      run.errors.push(`${label}:missing_category`);
      continue;
    }
    const made = await create(run, label, 'channel', channel.key, `/guilds/${run.guild.id}/channels`, {
      name: channel.name,
      type: channel.channelKind === 'forum' ? 15 : 0,
      ...(parent ? { parent_id: parent } : {}),
      ...overwrites,
    }, created);
    if (made) channel.discordChannelId = made;
  }
}

function uncheckedReason(hasGuild: boolean, hasClient: boolean) {
  if (!hasGuild) return 'edition_guild_missing';
  return hasClient ? 'discord_unreachable' : 'discord_bot_token_missing';
}
