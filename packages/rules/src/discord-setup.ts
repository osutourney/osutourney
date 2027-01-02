/**
 * The Discord layout of an edition: which roles and channels the platform knows, which of them it
 * cannot work without, and what each role may do in each channel. Shared by the dashboard, the
 * API that creates them and the worker that keeps members in step.
 */

export type DiscordPermissionFlags = { view: boolean; send: boolean };

export type DiscordSetupRole = {
  key: string;
  name: string;
  /** Discord integer color (0xRRGGBB). */
  color: number;
  enabled: boolean;
  mode?: 'create' | 'link';
  discordRoleId?: string;
};

export type DiscordSetupChannel = {
  key: string;
  name: string;
  enabled: boolean;
  permissionPreset: string;
  channelKind?: 'text' | 'forum';
  categoryId?: string;
  order?: number;
  discordChannelId?: string;
  /** `create`: made by the platform, which keeps its name in step. `link`: picked by the host. */
  mode?: 'create' | 'link';
  /** Write the permissions below on Discord. On for channels the platform creates. */
  syncPermissions?: boolean;
  rolePermissions?: Record<string, DiscordPermissionFlags>;
};

export type DiscordSetupCategory = {
  id: string; name: string; discordCategoryId?: string; order: number;
  /** `create`: made by the platform, which keeps its name in step. `link`: picked by the host. */
  mode?: 'create' | 'link';
};

export type EditionDiscordSetup = {
  status?: 'draft' | 'applied' | 'needs_permissions';
  categories?: DiscordSetupCategory[];
  roles?: DiscordSetupRole[];
  channels?: DiscordSetupChannel[];
  appliedAt?: string;
  lastError?: string;
};

export type DiscordRoleGroup = 'staff' | 'players';

type CatalogRole = { key: string; name: string; color: number; group: DiscordRoleGroup; required?: boolean; off?: boolean };

export const DISCORD_ROLE_CATALOG: readonly CatalogRole[] = [
  { key: 'host', name: 'Host', color: 0xe74c3c, group: 'staff', required: true },
  { key: 'co_host', name: 'Co-host', color: 0xe67e22, group: 'staff' },
  { key: 'regional_host', name: 'Regional host', color: 0xd35400, group: 'staff', off: true },
  { key: 'referee', name: 'Referee', color: 0x3498db, group: 'staff', required: true },
  { key: 'streamer', name: 'Streamer', color: 0x9b59b6, group: 'staff' },
  { key: 'caster', name: 'Caster', color: 0x8e44ad, group: 'staff' },
  { key: 'screener', name: 'Screener', color: 0x1abc9c, group: 'staff' },
  { key: 'mappooler', name: 'Mappooler', color: 0x2ecc71, group: 'staff' },
  { key: 'mapper', name: 'Mapper', color: 0x27ae60, group: 'staff' },
  { key: 'playtester', name: 'Playtester', color: 0x1abc9c, group: 'staff' },
  { key: 'replayer', name: 'Replayer', color: 0x16a085, group: 'staff' },
  { key: 'designer', name: 'Designer', color: 0x2980b9, group: 'staff', off: true },
  { key: 'sponsor', name: 'Sponsor', color: 0xf1c40f, group: 'staff' },
  { key: 'player', name: 'Player', color: 0x95a5a6, group: 'players', required: true },
  { key: 'screened', name: 'Screened', color: 0x58d68d, group: 'players' },
  { key: 'captain', name: 'Captain', color: 0xe91e63, group: 'players' },
  { key: 'disqualified', name: 'Disqualified', color: 0x5d6d7e, group: 'players' },
  { key: 'spectator', name: 'Spectator', color: 0x7f8c8d, group: 'players' },
];

/** The channel where staff look for someone to cover a match. */
export const STAFF_ANNOUNCEMENTS_CHANNEL = 'staff_announcements';

type CatalogChannel = { key: string; name: string; permissionPreset: string; channelKind?: 'forum'; required?: boolean; off?: boolean };

export const DISCORD_CHANNEL_CATALOG: readonly CatalogChannel[] = [
  { key: 'announcements', name: 'announcements', permissionPreset: 'announcements', required: true },
  { key: 'mini_announcements', name: 'mini-announcements', permissionPreset: 'mini_announcements' },
  { key: 'rules', name: 'rules', permissionPreset: 'rules' },
  { key: 'schedule', name: 'schedule', permissionPreset: 'schedule' },
  { key: 'streams', name: 'streams', permissionPreset: 'streams' },
  { key: 'general', name: 'general', permissionPreset: 'public_chat' },
  { key: 'questions', name: 'questions', permissionPreset: 'public_chat', channelKind: 'forum' },
  { key: 'mappool_feedback', name: 'mappool-feedback', permissionPreset: 'public_chat' },
  { key: 'team_changes', name: 'team-changes', permissionPreset: 'public_chat' },
  { key: 'bot_spam', name: 'bot-spam', permissionPreset: 'public_chat' },
  { key: 'unregister', name: 'unregister', permissionPreset: 'public_chat' },
  { key: 'staff_chat', name: 'staff-chat', permissionPreset: 'staff' },
  { key: STAFF_ANNOUNCEMENTS_CHANNEL, name: 'staff-announcements', permissionPreset: 'staff', off: true },
  { key: 'staff_rules', name: 'staff-rules', permissionPreset: 'staff_rules' },
  { key: 'referee', name: 'referee', permissionPreset: 'referee' },
  { key: 'streamers', name: 'streamers', permissionPreset: 'streamers' },
  { key: 'mappool', name: 'mappool', permissionPreset: 'mappool', off: true },
  { key: 'results', name: 'results', permissionPreset: 'results' },
  { key: 'match_pings', name: 'match-pings', permissionPreset: 'match_pings' },
  { key: 'looking_for_team', name: 'looking-for-team', permissionPreset: 'looking_for_team', off: true },
  { key: 'screenshots', name: 'screenshots', permissionPreset: 'screenshots', off: true },
];

export const DISCORD_PERMISSION_PRESETS = [
  'announcements', 'mini_announcements', 'rules', 'schedule', 'streams', 'public_chat', 'staff', 'staff_rules',
  'referee', 'streamers', 'mappool', 'results', 'match_pings', 'looking_for_team', 'screenshots',
] as const;

/** Permission key of `@everyone`: people without any role of the edition. */
export const EVERYONE = 'everyone';

/**
 * Discord ids end up in the path of requests made with the bot token, so nothing that could change
 * the path (`/`, `.`, `?`, `%`) is ever taken for one.
 */
export const isSafeDiscordId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(value);

const CUSTOM_PREFIX = 'custom_';
export const isCustomDiscordKey = (key: string) => key.startsWith(CUSTOM_PREFIX);
export const newDiscordKey = (seed = Math.random()) => `${CUSTOM_PREFIX}${Date.now().toString(36)}${seed.toString(36).slice(2, 6)}`;

export const isRequiredDiscordRole = (key: string) => DISCORD_ROLE_CATALOG.some((role) => role.key === key && role.required);
export const isRequiredDiscordChannel = (key: string) =>
  DISCORD_CHANNEL_CATALOG.some((channel) => channel.key === key && channel.required);

export const discordRoleGroup = (key: string): DiscordRoleGroup | 'custom' =>
  DISCORD_ROLE_CATALOG.find((role) => role.key === key)?.group ?? 'custom';

const STAFF_KEYS = DISCORD_ROLE_CATALOG.filter((role) => role.group === 'staff').map((role) => role.key);

const VIEW_SEND: DiscordPermissionFlags = { view: true, send: true };
const VIEW_ONLY: DiscordPermissionFlags = { view: true, send: false };
const HIDDEN: DiscordPermissionFlags = { view: false, send: false };

/** What each role may do in a channel of the preset, before the overrides of the channel. */
export function permissionSummaryForPreset(preset: string): Record<string, DiscordPermissionFlags> {
  const out: Record<string, DiscordPermissionFlags> = {};
  const set = (flags: DiscordPermissionFlags, ...keys: string[]) => {
    for (const key of keys) out[key] = flags;
  };
  set(HIDDEN, EVERYONE, ...DISCORD_ROLE_CATALOG.map((role) => role.key));
  const managers = ['host', 'co_host'];
  const competitors = ['captain', 'player', 'screened'];
  const readers = [...competitors, 'spectator', 'disqualified', EVERYONE];

  switch (preset) {
    case 'announcements':
    case 'mini_announcements':
    case 'rules':
    case 'staff_rules':
      set(VIEW_ONLY, ...STAFF_KEYS, ...(preset === 'staff_rules' ? [] : readers));
      set(VIEW_SEND, ...managers);
      break;
    case 'results':
    case 'match_pings':
    case 'streams':
      set(VIEW_SEND, ...STAFF_KEYS);
      set(VIEW_ONLY, ...readers);
      break;
    case 'schedule':
      set(VIEW_ONLY, ...STAFF_KEYS, ...readers);
      set(VIEW_SEND, ...managers, 'regional_host', 'referee', 'captain');
      break;
    case 'staff':
      set(VIEW_SEND, ...STAFF_KEYS);
      break;
    case 'referee':
      set(VIEW_SEND, ...managers, 'referee');
      break;
    case 'streamers':
      set(VIEW_SEND, ...managers, 'streamer', 'caster');
      break;
    case 'mappool':
      set(VIEW_SEND, ...managers, 'mappooler', 'mapper', 'playtester', 'replayer');
      break;
    case 'public_chat':
    case 'screenshots':
      set(VIEW_SEND, ...STAFF_KEYS, ...competitors, 'spectator', EVERYONE);
      set(VIEW_ONLY, 'disqualified');
      break;
    case 'looking_for_team':
      set(VIEW_SEND, ...STAFF_KEYS, ...competitors);
      set(VIEW_ONLY, 'spectator', 'disqualified', EVERYONE);
      break;
    default:
      set(VIEW_SEND, 'host');
      break;
  }
  return out;
}

/** What the preset says; a role it does not know sees what anyone without a role sees. */
function presetFlags(preset: string, roleKey: string): DiscordPermissionFlags {
  const summary = permissionSummaryForPreset(preset);
  return summary[roleKey] ?? summary[EVERYONE] ?? HIDDEN;
}

export function channelPermissionFlags(channel: DiscordSetupChannel, roleKey: string): DiscordPermissionFlags {
  const own = channel.rolePermissions?.[roleKey];
  if (own) return own;
  // A custom role follows whatever the host gave everyone in this channel.
  if (isCustomDiscordKey(roleKey)) return channel.rolePermissions?.[EVERYONE] ?? presetFlags(channel.permissionPreset, EVERYONE);
  return presetFlags(channel.permissionPreset, roleKey);
}

/** Toggle one flag. Writing implies seeing, and an override equal to the preset is dropped. */
export function toggleChannelPermission(
  channel: DiscordSetupChannel, roleKey: string, field: keyof DiscordPermissionFlags,
): DiscordSetupChannel {
  const { [roleKey]: _own, ...others } = channel.rolePermissions ?? {};
  const baseline = channelPermissionFlags({ ...channel, rolePermissions: others }, roleKey);
  const current = channelPermissionFlags(channel, roleKey);
  const next = { ...current, [field]: !current[field] };
  if (field === 'send' && next.send) next.view = true;
  if (field === 'view' && !next.view) next.send = false;
  const overrides = { ...(channel.rolePermissions ?? {}) };
  if (next.view === baseline.view && next.send === baseline.send) delete overrides[roleKey];
  else overrides[roleKey] = next;
  return { ...channel, rolePermissions: overrides };
}

const DEFAULT_CATEGORY = 'cat-default';

const catalogRole = (role: CatalogRole, enabled: boolean): DiscordSetupRole =>
  ({ key: role.key, name: role.name, color: role.color, enabled, mode: 'create' });

const catalogChannel = (channel: CatalogChannel, enabled: boolean): DiscordSetupChannel => ({
  key: channel.key,
  name: channel.name,
  enabled,
  permissionPreset: channel.permissionPreset,
  channelKind: channel.channelKind ?? 'text',
  categoryId: enabled ? DEFAULT_CATEGORY : undefined,
  syncPermissions: true,
  rolePermissions: {},
});

export function buildDefaultDiscordSetup(categoryName = 'Edition'): EditionDiscordSetup {
  return {
    status: 'draft',
    categories: [{ id: DEFAULT_CATEGORY, name: categoryName, order: 0 }],
    roles: DISCORD_ROLE_CATALOG.map((role) => catalogRole(role, !role.off)),
    channels: DISCORD_CHANNEL_CATALOG.map((channel, order) => ({ ...catalogChannel(channel, !channel.off), order })),
  };
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

const entries = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value : []).map((entry) => (typeof entry === 'string' ? { key: entry, name: entry } : record(entry)));

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const discordId = (value: unknown) => (isSafeDiscordId(text(value)) ? text(value) : undefined);
const storedMode = (value: unknown): 'create' | 'link' | undefined => (value === 'link' || value === 'create' ? value : undefined);

/**
 * A stored setup made complete: missing catalog entries are added switched off (the host opts in),
 * the required ones are switched on, and what an older version saved keeps loading.
 */
export function normalizeDiscordSetup(raw: unknown): EditionDiscordSetup {
  const source = record(raw);
  if (!Object.keys(source).length) return buildDefaultDiscordSetup();

  const categories: DiscordSetupCategory[] = entries(source.categories).map((entry, index) => ({
    id: text(entry.id) ?? `cat-${index}`,
    name: text(entry.name) ?? 'Edition',
    discordCategoryId: discordId(entry.discordCategoryId),
    mode: storedMode(entry.mode),
    order: typeof entry.order === 'number' ? entry.order : index,
  }));
  if (!categories.length) {
    const legacy = record(source.category);
    categories.push({
      id: DEFAULT_CATEGORY, name: text(legacy.name) ?? 'Edition', discordCategoryId: discordId(legacy.discordCategoryId), order: 0,
    });
  }
  const firstCategory = categories[0]!.id;

  const storedRoles = entries(source.roles).filter((entry) => entry.key !== 'tryout_host');
  const roles: DiscordSetupRole[] = storedRoles.map((entry) => {
    const key = text(entry.key) ?? text(entry.name) ?? '';
    const known = DISCORD_ROLE_CATALOG.find((role) => role.key === key);
    const discordRoleId = discordId(entry.discordRoleId);
    return {
      key,
      name: typeof entry.name === 'string' ? entry.name : known?.name ?? key,
      color: typeof entry.color === 'number' ? entry.color : known?.color ?? 0x95a5a6,
      enabled: isRequiredDiscordRole(key) || entry.enabled !== false,
      mode: entry.mode === 'link' || (entry.mode !== 'create' && discordRoleId) ? 'link' as const : 'create' as const,
      discordRoleId,
    };
  }).filter((role) => role.key);
  for (const role of DISCORD_ROLE_CATALOG) {
    if (roles.some((row) => row.key === role.key)) continue;
    roles.push(catalogRole(role, Boolean(role.required) || (!storedRoles.length && !role.off)));
  }

  const channels: DiscordSetupChannel[] = entries(source.channels).map((entry, index) => {
    const key = text(entry.key) ?? text(entry.name) ?? '';
    const known = DISCORD_CHANNEL_CATALOG.find((channel) => channel.key === key);
    const enabled = isRequiredDiscordChannel(key) || entry.enabled !== false;
    const discordChannelId = discordId(entry.discordChannelId);
    const overrides = { ...record(entry.rolePermissions) } as Record<string, DiscordPermissionFlags>;
    delete overrides.tryout_host;
    return {
      key,
      name: typeof entry.name === 'string' ? entry.name : known?.name ?? key,
      enabled,
      permissionPreset: text(entry.permissionPreset) ?? known?.permissionPreset ?? 'public_chat',
      channelKind: entry.channelKind === 'forum' ? 'forum' as const : 'text' as const,
      categoryId: enabled ? text(entry.categoryId) ?? firstCategory : undefined,
      order: typeof entry.order === 'number' ? entry.order : index,
      discordChannelId,
      mode: storedMode(entry.mode),
      // A channel that already existed keeps its permissions until the host says otherwise.
      syncPermissions: typeof entry.syncPermissions === 'boolean' ? entry.syncPermissions : !discordChannelId,
      rolePermissions: overrides,
    };
  }).filter((channel) => channel.key);
  for (const channel of DISCORD_CHANNEL_CATALOG) {
    if (channels.some((row) => row.key === channel.key)) continue;
    const added = catalogChannel(channel, Boolean(channel.required));
    channels.push({ ...added, categoryId: added.enabled ? firstCategory : undefined, order: channels.length });
  }

  return {
    status: source.status === 'applied' || source.status === 'needs_permissions' ? source.status : 'draft',
    appliedAt: text(source.appliedAt),
    lastError: text(source.lastError),
    categories,
    roles,
    channels,
  };
}

/** The keys of a draft that the host edits; the rest is written by the server. */
export function discordSetupPayload(setup: EditionDiscordSetup): Record<string, unknown> {
  return { categories: setup.categories ?? [], roles: setup.roles ?? [], channels: setup.channels ?? [] };
}

/** Discord rejects a role or channel without a name, or a name over 100 characters. */
export function discordSetupNamesValid(setup: EditionDiscordSetup): boolean {
  return [...(setup.categories ?? []), ...(setup.roles ?? []), ...(setup.channels ?? [])]
    .filter((entry) => !('enabled' in entry) || entry.enabled)
    .every((entry) => entry.name.trim().length > 0 && entry.name.trim().length <= 100);
}

const VIEW_BITS = (1n << 10n) | (1n << 16n); // view channel, read history
const SEND_BITS = (1n << 11n) | (1n << 35n) | (1n << 38n); // send, open threads, send in threads

/**
 * What the invite asks for, and no more (never Administrator): manage channels, roles and
 * events, plus what the bot posts and what it has to hold itself to grant it in a channel.
 */
export const DISCORD_BOT_PERMISSIONS = String(
  VIEW_BITS | SEND_BITS
  | (1n << 4n) // manage channels
  | (1n << 14n) // embed links
  | (1n << 15n) // attach files
  // Mention everyone, here and all roles: so role pings notify. No send path allows everyone or here.
  | (1n << 17n)
  | (1n << 28n) // manage roles
  | (1n << 33n) // manage events
  | (1n << 44n), // create events
);

export type DiscordOverwrite = { id: string; type: 0 | 1; allow: string; deny: string };

const bits = (flags: DiscordPermissionFlags) => (flags.view ? VIEW_BITS : 0n) | (flags.send ? SEND_BITS : 0n);

/**
 * The permission overwrites of a channel. Discord lets any role of a member allow what another
 * denies, so roles only deny what `@everyone` is given and they are not.
 */
export function discordChannelOverwrites(
  channel: DiscordSetupChannel, roleIds: ReadonlyMap<string, string>, guildId: string, botUserId?: string,
): DiscordOverwrite[] {
  const everyone = bits(channelPermissionFlags(channel, EVERYONE));
  const out: DiscordOverwrite[] = [
    { id: guildId, type: 0, allow: String(everyone), deny: String((VIEW_BITS | SEND_BITS) & ~everyone) },
  ];
  for (const [key, id] of roleIds) {
    // An allow of any role beats the deny of another (a disqualified player, say): a custom role
    // gets an overwrite only where the host set one.
    if (isCustomDiscordKey(key) && !channel.rolePermissions?.[key]) continue;
    const allow = bits(channelPermissionFlags(channel, key));
    const deny = everyone & ~allow;
    if (allow || deny) out.push({ id, type: 0, allow: String(allow), deny: String(deny) });
  }
  if (botUserId) out.push({ id: botUserId, type: 1, allow: String(VIEW_BITS | SEND_BITS), deny: '0' });
  return out;
}

export function discordChannel(editionSettings: unknown, key: string): string | null {
  const channel = entries(record(record(editionSettings).discordSetup).channels)
    .find((row) => row.key === key && row.enabled !== false);
  return discordId(channel?.discordChannelId) ?? null;
}

/** The channel to ask staff in, from the settings of an edition; `null` when the host set none. */
export const discordAnnouncementsChannel = (editionSettings: unknown) =>
  discordChannel(editionSettings, STAFF_ANNOUNCEMENTS_CHANNEL);
