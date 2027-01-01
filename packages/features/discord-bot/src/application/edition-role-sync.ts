import { isSafeDiscordId } from '@osutourney/rules/discord-setup'

/** Minimal write surface used by roster Discord sync (DiscordGuildService). */
export type DiscordRoleGuildPort = {
  createRole(guildId: string, body: { name: string; color?: number; mentionable?: boolean }): Promise<string | null>
  renameRole(guildId: string, roleId: string, name: string): Promise<boolean>
  deleteRole(guildId: string, roleId: string): Promise<boolean>
  addMemberRole(guildId: string, discordUserId: string, roleId: string): Promise<boolean>
  removeMemberRole(guildId: string, discordUserId: string, roleId: string): Promise<boolean>
}

export type DiscordSetupRoleLike = {
  key?: unknown
  name?: unknown
  color?: unknown
  enabled?: unknown
  mode?: unknown
  discordRoleId?: unknown
}

export type EditionDiscordSetupLike = {
  roles?: unknown
  channels?: unknown
  categories?: unknown
}

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function roleList(setup: EditionDiscordSetupLike | Record<string, unknown> | null | undefined): DiscordSetupRoleLike[] {
  const roles = asObject(setup).roles
  return Array.isArray(roles) ? roles as DiscordSetupRoleLike[] : []
}

/** Resolve a configured setup role id by key (enabled only). */
export function discordRoleIdForKey(
  setup: EditionDiscordSetupLike | Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  const match = roleList(setup).find((row) => String(row.key ?? '') === key)
  if (!match || match.enabled === false) return null
  return isSafeDiscordId(match.discordRoleId) ? match.discordRoleId : null
}

export function discordRoleIdsForStaffRoles(
  setup: EditionDiscordSetupLike | Record<string, unknown> | null | undefined,
  staffRoles: readonly string[],
): string[] {
  const ids = new Set<string>()
  for (const role of staffRoles) {
    const id = discordRoleIdForKey(setup, role)
    if (id) ids.add(id)
  }
  return [...ids]
}

/**
 * Best-effort member role assign/remove. Never throws — callers skip when
 * discordId / role ids / bot token are missing.
 */
export async function assignDiscordRoles(
  guild: DiscordRoleGuildPort,
  guildId: string,
  discordUserId: string | null | undefined,
  roleIds: readonly string[],
): Promise<{ assigned: string[]; skipped: boolean }> {
  if (!discordUserId || !guildId || roleIds.length === 0) {
    return { assigned: [], skipped: true }
  }
  const assigned: string[] = []
  for (const roleId of roleIds) {
    if (await guild.addMemberRole(guildId, discordUserId, roleId)) assigned.push(roleId)
  }
  return { assigned, skipped: assigned.length === 0 }
}

export async function removeDiscordRoles(
  guild: DiscordRoleGuildPort,
  guildId: string,
  discordUserId: string | null | undefined,
  roleIds: readonly string[],
): Promise<{ removed: string[]; skipped: boolean }> {
  if (!discordUserId || !guildId || roleIds.length === 0) {
    return { removed: [], skipped: true }
  }
  const removed: string[] = []
  for (const roleId of roleIds) {
    if (await guild.removeMemberRole(guildId, discordUserId, roleId)) removed.push(roleId)
  }
  return { removed, skipped: removed.length === 0 }
}

export function teamDiscordRoleId(settings: unknown): string | null {
  const id = asObject(settings).discordRoleId
  return isSafeDiscordId(id) ? id : null
}

export function withTeamDiscordRoleId(settings: unknown, discordRoleId: string | null) {
  const next = { ...asObject(settings) }
  if (discordRoleId) next.discordRoleId = discordRoleId
  else delete next.discordRoleId
  return next
}
