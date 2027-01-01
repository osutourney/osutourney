type Row = Record<string, unknown>

export type Pooler = { id: string; name: string; avatar: string | null }

/** Staff with the mappooler role are the edition's poolers (they pick the maps). */
export const POOLER_ROLE = "mappooler"

function rolesOf(row: Row): string[] {
  const single = row.roles ? [row.roles] : []
  const raw = Array.isArray(row.roles) ? row.roles : single
  return raw.map((role) => String(role))
}

/** Active staff rows holding the pooler role; tolerant of unexpected payloads. */
export function filterPoolerRows(staff: unknown): Row[] {
  if (!Array.isArray(staff)) return []
  return (staff as Row[]).filter((row) => row.active !== false && rolesOf(row).includes(POOLER_ROLE))
}

/** The `poolers` list the API attaches to a mappool: everyone credited on at least one beatmap. */
export function poolersFromApi(value: unknown): Pooler[] {
  if (!Array.isArray(value)) return []
  return (value as Row[]).flatMap((row) => {
    const name = typeof row.name === "string" ? row.name.trim() : ""
    if (!name || row.id == null) return []
    const avatar = typeof row.avatarUrl === "string" && row.avatarUrl ? row.avatarUrl : null
    return [{ id: String(row.id), name, avatar }]
  })
}