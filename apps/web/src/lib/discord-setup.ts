/**
 * Edition Discord setup model. Kept in sync with the original manager so a
 * draft created there can be opened, edited and applied here.
 */

export type DiscordSetupRoleMode = "create" | "link"

export type DiscordSetupRole = {
  key: string
  name: string
  /** Discord integer color (0xRRGGBB). */
  color: number
  enabled: boolean
  mode?: DiscordSetupRoleMode
  discordRoleId?: string
  clearAssignedMembers?: boolean
}

export type DiscordPermissionFlags = { view: boolean; send: boolean }

export type DiscordSetupChannel = {
  key: string
  name: string
  enabled: boolean
  permissionPreset: string
  channelKind?: "text" | "forum"
  categoryId?: string
  order?: number
  discordChannelId?: string
  rolePermissions?: Record<string, DiscordPermissionFlags>
}

export type DiscordSetupCategory = {
  id: string
  name: string
  discordCategoryId?: string
  order: number
  clearExistingChannels?: boolean
}

export type EditionDiscordSetup = {
  status?: "draft" | "applied" | "needs_permissions"
  categories?: DiscordSetupCategory[]
  roles?: DiscordSetupRole[]
  channels?: DiscordSetupChannel[]
  draftRevision?: number
  appliedAt?: string
  lastSyncedFromDiscordAt?: string
  lastError?: string
}

export const ROLE_KEYS = [
  "host",
  "co_host",
  "sponsor",
  "streamer",
  "caster",
  "referee",
  "screener",
  "playtester",
  "replayer",
  "mappooler",
  "mapper",
  "captain",
  "player",
  "spectator",
] as const

export const ROLE_COLORS: Record<string, number> = {
  host: 0xe74c3c,
  co_host: 0xe67e22,
  sponsor: 0xf1c40f,
  streamer: 0x9b59b6,
  caster: 0x8e44ad,
  referee: 0x3498db,
  screener: 0x1abc9c,
  playtester: 0x1abc9c,
  replayer: 0x16a085,
  mappooler: 0x2ecc71,
  mapper: 0x27ae60,
  captain: 0xe91e63,
  player: 0x95a5a6,
  spectator: 0x7f8c8d,
}

export const ROLE_NAMES: Record<string, string> = {
  host: "Host",
  co_host: "Co-host",
  sponsor: "Sponsor",
  streamer: "Streamer",
  caster: "Caster",
  referee: "Referee",
  screener: "Screener",
  playtester: "Playtester",
  replayer: "Replayer",
  mappooler: "Mappooler",
  mapper: "Mapper",
  captain: "Captain",
  player: "Player",
  spectator: "Spectator",
}

export const DEFAULT_CHANNELS: Array<{
  key: string
  name: string
  permissionPreset: string
  enabled?: boolean
  channelKind?: "text" | "forum"
}> = [
  { key: "announcements", name: "announcements", permissionPreset: "announcements" },
  { key: "mini_announcements", name: "mini-announcements", permissionPreset: "mini_announcements" },
  { key: "rules", name: "rules", permissionPreset: "rules" },
  { key: "schedule", name: "schedule", permissionPreset: "schedule" },
  { key: "streams", name: "streams", permissionPreset: "streams" },
  { key: "general", name: "general", permissionPreset: "public_chat" },
  { key: "questions", name: "questions", permissionPreset: "public_chat", channelKind: "forum" },
  { key: "mappool_feedback", name: "mappool-feedback", permissionPreset: "public_chat" },
  { key: "team_changes", name: "team-changes", permissionPreset: "public_chat" },
  { key: "bot_spam", name: "bot-spam", permissionPreset: "public_chat" },
  { key: "unregister", name: "unregister", permissionPreset: "public_chat" },
  { key: "staff_chat", name: "staff-chat", permissionPreset: "staff" },
  { key: "staff_rules", name: "staff-rules", permissionPreset: "staff_rules" },
  { key: "referee", name: "referee", permissionPreset: "referee" },
  { key: "streamers", name: "streamers", permissionPreset: "streamers" },
  { key: "mappool", name: "mappool", permissionPreset: "mappool", enabled: false },
  { key: "results", name: "results", permissionPreset: "results" },
  { key: "match_pings", name: "match-pings", permissionPreset: "match_pings" },
  { key: "looking_for_team", name: "looking-for-team", permissionPreset: "looking_for_team", enabled: false },
  { key: "screenshots", name: "screenshots", permissionPreset: "screenshots", enabled: false },
]

export const DISCORD_CHANNEL_CATALOG = DEFAULT_CHANNELS

function fromRoleKey(key: string): string {
  if (["captain", "player", "spectator"].includes(key)) return `discordSetup.roleKeys.${key}`
  return `staff.roles.${key}`
}

export function roleLabelKey(key: string): string {
  return fromRoleKey(key)
}

export function colorToHex(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, "0").toUpperCase()}`
}

export function hexToColor(hex: string): number {
  const raw = hex.replace("#", "")
  if (!/^[0-9a-f]{6}$/i.test(raw)) return 0x95a5a6
  return Number.parseInt(raw, 16)
}

export function newDiscordCategoryId(): string {
  return `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function buildDefaultDiscordSetup(input: {
  categoryName?: string
} = {}): EditionDiscordSetup {
  const categoryId = "cat-default"
  let order = 0
  return {
    status: "draft",
    categories: [{ id: categoryId, name: input.categoryName || "Edition", order: 0 }],
    roles: ROLE_KEYS.map((key) => ({
      key,
      name: ROLE_NAMES[key] ?? key,
      color: ROLE_COLORS[key] ?? 0x95a5a6,
      enabled: true,
      mode: "create",
      clearAssignedMembers: false,
    })),
    channels: DEFAULT_CHANNELS.map((channel) => {
      const enabled = channel.enabled !== false
      return {
        key: channel.key,
        name: channel.name,
        enabled,
        permissionPreset: channel.permissionPreset,
        channelKind: channel.channelKind ?? "text",
        categoryId: enabled ? categoryId : undefined,
        order: enabled ? order++ : 0,
        rolePermissions: {},
      }
    }),
    draftRevision: 0,
  }
}

/** Append catalog channels missing from an older setup without touching user data. */
export function ensureDiscordSetupChannels(setup: EditionDiscordSetup): EditionDiscordSetup {
  const channels = [...(setup.channels ?? [])]
  const known = new Set(channels.map((channel) => channel.key))
  for (const channel of DEFAULT_CHANNELS) {
    if (known.has(channel.key)) continue
    channels.push({
      key: channel.key,
      name: channel.name,
      enabled: false,
      permissionPreset: channel.permissionPreset,
      channelKind: channel.channelKind ?? "text",
      rolePermissions: {},
    })
  }
  return { ...setup, channels }
}

/** Drop legacy V0 roles/permissions that have no V1 equivalent. */
function withoutLegacyRoles(setup: EditionDiscordSetup): EditionDiscordSetup {
  return {
    ...setup,
    roles: (setup.roles ?? []).filter((role) => role.key !== "tryout_host"),
    channels: (setup.channels ?? []).map((channel) => ({
      ...channel,
      rolePermissions: Object.fromEntries(
        Object.entries(channel.rolePermissions ?? {}).filter(([key]) => key !== "tryout_host"),
      ),
    })),
  }
}

export function discordSetupRolesValid(roles: DiscordSetupRole[]): boolean {
  return roles.every((role) => Boolean(role.name.trim()))
}

/** Server-facing payload: only categories, roles and channels are persisted. */
export function payloadFromDraft(setup: EditionDiscordSetup): Record<string, unknown> {
  const clean = withoutLegacyRoles(setup)
  const roles = (clean.roles ?? []).map((role) => ({
    key: role.key,
    name: role.name,
    color: role.color,
    enabled: true,
    mode: role.mode ?? (role.discordRoleId ? "link" : "create"),
    discordRoleId: role.discordRoleId,
    clearAssignedMembers: Boolean(role.clearAssignedMembers),
  }))
  const channels = (clean.channels ?? []).map((channel) => ({
    key: channel.key,
    name: channel.name,
    enabled: Boolean(channel.enabled),
    permissionPreset: channel.permissionPreset,
    channelKind: channel.channelKind ?? "text",
    rolePermissions: channel.rolePermissions ?? {},
    discordChannelId: channel.discordChannelId,
    categoryId: channel.enabled ? channel.categoryId : undefined,
    order: channel.enabled ? channel.order ?? 0 : 0,
  }))
  return {
    categories: (setup.categories ?? []).map((category, index) => ({
      id: category.id,
      name: category.name,
      discordCategoryId: category.discordCategoryId,
      order: category.order ?? index,
      clearExistingChannels: Boolean(category.clearExistingChannels),
    })),
    roles,
    channels,
  }
}

/** Migrate legacy `category` into `categories` and fill in missing catalog entries. */
export function normalizeDiscordSetup(raw: unknown): EditionDiscordSetup {
  if (!raw || typeof raw !== "object") return buildDefaultDiscordSetup()
  const record = raw as Record<string, unknown>
  const nested =
    record.setup && typeof record.setup === "object"
      ? (record.setup as EditionDiscordSetup)
      : (raw as EditionDiscordSetup)

  const legacyCategory = (record as { category?: { name?: string; discordCategoryId?: string } })
    .category
  const rawCategories = nested.categories ?? []
  const categories = rawCategories.length
    ? rawCategories.map((category, index) => ({ ...category, order: category.order ?? index }))
    : [
        {
          id: "cat-default",
          name: legacyCategory?.name || "Edition",
          discordCategoryId: legacyCategory?.discordCategoryId,
          order: 0,
        },
      ]
  const categoryId = categories[0]!.id
  const rawRoles = nested.roles ?? []
  const roles = rawRoles.length
    ? rawRoles.map((role) => ({
        ...role,
        mode: role.mode ?? (role.discordRoleId ? "link" : "create"),
        clearAssignedMembers: Boolean(role.clearAssignedMembers),
      }))
    : buildDefaultDiscordSetup().roles ?? []
  const channels = (nested.channels ?? []).map((channel) => ({
    ...channel,
    channelKind: channel.channelKind ?? "text",
    rolePermissions: channel.rolePermissions ?? {},
  }))

  return withoutLegacyRoles(ensureDiscordSetupChannels({
    ...nested,
    categories,
    roles,
    channels: channels.map((channel) =>
      channel.enabled && !channel.categoryId ? { ...channel, categoryId } : channel,
    ),
  }))
}

/** Baseline permissions for a preset. Sparse overrides are layered on top. */
export function permissionSummaryForPreset(preset: string): Record<string, DiscordPermissionFlags> {
  const viewSend: DiscordPermissionFlags = { view: true, send: true }
  const viewOnly: DiscordPermissionFlags = { view: true, send: false }
  const hidden: DiscordPermissionFlags = { view: false, send: false }
  const staffRoles = [
    "host", "co_host", "sponsor", "streamer", "caster", "referee",
    "screener", "playtester", "replayer", "mappooler", "mapper",
  ]
  const out: Record<string, DiscordPermissionFlags> = {}
  for (const key of ROLE_KEYS) out[key] = hidden

  switch (preset) {
    case "announcements":
    case "mini_announcements":
    case "rules":
      for (const key of staffRoles) out[key] = viewOnly
      out.host = viewSend
      out.co_host = viewSend
      out.captain = viewOnly
      out.player = viewOnly
      out.spectator = viewOnly
      break
    case "results":
    case "match_pings":
    case "streams":
      for (const key of staffRoles) out[key] = viewSend
      out.captain = viewOnly
      out.player = viewOnly
      out.spectator = viewOnly
      break
    case "schedule":
      out.host = viewSend
      out.co_host = viewSend
      out.referee = viewSend
      out.captain = viewSend
      out.player = viewOnly
      break
    case "staff":
      for (const key of staffRoles) out[key] = viewSend
      break
    case "staff_rules":
      for (const key of staffRoles) out[key] = viewOnly
      out.host = viewSend
      out.co_host = viewSend
      break
    case "referee":
      out.host = viewSend
      out.co_host = viewSend
      out.referee = viewSend
      break
    case "streamers":
      out.host = viewSend
      out.co_host = viewSend
      out.streamer = viewSend
      out.caster = viewSend
      break
    case "mappool":
      out.host = viewSend
      out.co_host = viewSend
      out.mappooler = viewSend
      out.mapper = viewSend
      out.playtester = viewSend
      out.replayer = viewSend
      break
    case "public_chat":
    case "screenshots":
      for (const key of staffRoles) out[key] = viewSend
      out.captain = viewSend
      out.player = viewSend
      out.spectator = viewSend
      break
    case "looking_for_team":
      for (const key of staffRoles) out[key] = viewSend
      out.captain = viewSend
      out.player = viewSend
      out.spectator = viewOnly
      break
    default:
      out.host = viewSend
      break
  }
  return out
}

export function channelPermissionFlags(
  channel: DiscordSetupChannel,
  roles: DiscordSetupRole[] = [],
): Record<string, DiscordPermissionFlags> {
  const base = permissionSummaryForPreset(channel.permissionPreset)
  const out = { ...base }
  for (const role of roles) {
    const override = channel.rolePermissions?.[role.key]
    if (override) out[role.key] = { ...override }
  }
  return out
}

/** Toggle one flag, keeping invariants and dropping no-op overrides. */
export function toggleChannelPermission(
  channel: DiscordSetupChannel,
  roleKey: string,
  field: keyof DiscordPermissionFlags,
): DiscordSetupChannel {
  const baseline = permissionSummaryForPreset(channel.permissionPreset)[roleKey] ?? {
    view: false,
    send: false,
  }
  const current = channel.rolePermissions?.[roleKey] ?? baseline
  const next = { ...current, [field]: !current[field] }
  if (field === "send" && next.send) next.view = true
  if (field === "view" && !next.view) next.send = false
  const overrides = { ...(channel.rolePermissions ?? {}) }
  if (next.view === baseline.view && next.send === baseline.send) delete overrides[roleKey]
  else overrides[roleKey] = next
  return { ...channel, rolePermissions: overrides }
}
