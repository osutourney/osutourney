

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "role", "status"] as const

export function rolesOf(row: Row): string[] {
  if (Array.isArray(row.roles)) return [...new Set(row.roles.map(String))]
  return row.roles ? [String(row.roles)] : []
}

export function isManageAllRoles(roles: string[]) {
  return roles.includes("host") || roles.includes("co_host")
}

export function isHostRoles(roles: string[]) {
  return roles.includes("host")
}
