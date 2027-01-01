/** What a server really has, and whether a setup may name it. */
import type { EditionDiscordSetup } from '@osutourney/rules/discord-setup';
import type { DiscordProvisioner } from '../domain/discord-provisioner.js';

type GuildRole = { id: string; name: string; color: number; managed: boolean; permissions: string; position: number };
type GuildChannel = { id: string; type: number; name: string; parent_id?: string | null };
export type Guild = { id: string; roles: Map<string, GuildRole>; channels: Map<string, GuildChannel> };

export type SetupKind = 'category' | 'role' | 'channel';

const CATEGORY = 4;
/** Text, announcement and forum. */
const TEXT_CHANNELS = [0, 5, 15];
/** Whoever holds one of these runs the server, so the bot must not hand it out. */
const MANAGING_PERMISSIONS = [1n, 2n, 3n, 4n, 5n, 28n, 29n, 40n].reduce((all, bit) => all | (1n << bit), 0n);

export async function loadGuild(discord: DiscordProvisioner, guildId: string): Promise<Guild | null> {
  const [roles, channels] = await Promise.all([
    discord('GET', `/guilds/${guildId}/roles`), discord('GET', `/guilds/${guildId}/channels`),
  ]);
  if (!roles.ok || !channels.ok || !Array.isArray(roles.data) || !Array.isArray(channels.data)) return null;
  const byId = <T extends { id: string }>(rows: unknown[]) => new Map((rows as T[]).map((row) => [row.id, row]));
  return { id: guildId, roles: byId<GuildRole>(roles.data), channels: byId<GuildChannel>(channels.data) };
}

/** The Discord id of every entry of a setup, by `kind:key`. */
export function setupIds(setup: EditionDiscordSetup): Map<string, string> {
  const rows: Array<[SetupKind, string, string | undefined]> = [
    ...(setup.categories ?? []).map((row): [SetupKind, string, string | undefined] => ['category', row.id, row.discordCategoryId]),
    ...(setup.roles ?? []).map((row): [SetupKind, string, string | undefined] => ['role', row.key, row.discordRoleId]),
    ...(setup.channels ?? []).map((row): [SetupKind, string, string | undefined] => ['channel', row.key, row.discordChannelId]),
  ];
  return new Map(rows.flatMap(([kind, key, id]) => (id ? [[`${kind}:${key}`, id]] : [])));
}

function forbiddenRole(role: GuildRole, guildId: string) {
  return role.id === guildId || role.managed || (BigInt(role.permissions || '0') & MANAGING_PERMISSIONS) !== 0n;
}

/**
 * Every id must be of this server. One that was already saved and is gone (deleted in Discord, or
 * the tournament moved) is forgotten so it is created again; one sent now is refused. Returns the
 * refusals and the entries it forgot.
 */
export function checkSetup(setup: EditionDiscordSetup, saved: ReadonlyMap<string, string>, guild: Guild) {
  const errors: string[] = [];
  const forgotten: string[] = [];
  const known = (label: string, key: string, id: string, found: boolean) => {
    if (found) return true;
    if (saved.get(key) === id) forgotten.push(key);
    else errors.push(`${label}:not_in_server`);
    return false;
  };
  for (const category of setup.categories ?? []) {
    const id = category.discordCategoryId;
    if (!id) continue;
    if (!known(`categories:${category.id}`, `category:${category.id}`, id, guild.channels.has(id))) {
      delete category.discordCategoryId;
    } else if (guild.channels.get(id)!.type !== CATEGORY) errors.push(`categories:${category.id}:wrong_kind`);
  }
  for (const role of setup.roles ?? []) {
    const id = role.discordRoleId;
    if (!id) continue;
    if (!known(`roles:${role.key}`, `role:${role.key}`, id, guild.roles.has(id))) {
      delete role.discordRoleId;
      continue;
    }
    // A role the platform made may be given more by the server itself; a picked one may not.
    const picked = role.mode === 'link' || saved.get(`role:${role.key}`) !== id;
    if (picked && forbiddenRole(guild.roles.get(id)!, guild.id)) errors.push(`roles:${role.key}:forbidden_role`);
  }
  for (const channel of setup.channels ?? []) {
    const id = channel.discordChannelId;
    if (!id) continue;
    if (!known(`channels:${channel.key}`, `channel:${channel.key}`, id, guild.channels.has(id))) {
      delete channel.discordChannelId;
      // It comes back as a new one: never without its permissions.
      channel.syncPermissions = true;
    } else if (!TEXT_CHANNELS.includes(guild.channels.get(id)!.type)) errors.push(`channels:${channel.key}:wrong_kind`);
  }
  return { errors, forgotten };
}

/** Linked roles the bot cannot give because they sit above its own. */
export async function rolesAboveBot(discord: DiscordProvisioner, guild: Guild, setup: EditionDiscordSetup, botId: string) {
  const member = await discord('GET', `/guilds/${guild.id}/members/${botId}`);
  const held = member.ok ? (member.data as { roles?: string[] }).roles : undefined;
  if (!held) return [];
  const top = Math.max(0, ...held.map((id) => guild.roles.get(id)?.position ?? 0));
  return (setup.roles ?? [])
    .filter((role) => role.enabled && role.mode === 'link' && (guild.roles.get(role.discordRoleId ?? '')?.position ?? -1) >= top)
    .map((role) => `roles:${role.key}:above_bot`);
}
