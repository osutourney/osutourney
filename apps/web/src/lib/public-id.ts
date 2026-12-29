import { parseEntityId } from '@osutourney/contracts/ids';

/** Prefer numeric public `id` for routes. */
export function publicTournamentId(row: Record<string, unknown> | null | undefined): string {
  if (!row) return ""
  for (const key of ["tournament_id", "id"]) {
    const value = row[key]
    if (value == null) continue
    const raw = String(value).trim()
    if (/^\d{1,18}$/.test(raw)) return raw
  }
  return ""
}

export function publicEditionId(row: Record<string, unknown> | null | undefined): string {
  if (!row) return ""
  for (const key of ["edition_id", "id"]) {
    const value = row[key]
    if (value == null) continue
    const raw = String(value).trim()
    if (/^\d{1,18}$/.test(raw)) return raw
  }
  return ""
}

/** Route param / API id ref → domain bigint id. */
export function toEntityId(ref: string | number): number {
  const id = parseEntityId(ref)
  if (!id) throw new Error("Invalid id")
  return id
}

export function toEntityIdOrUndefined(
  ref: string | number | null | undefined,
): number | undefined {
  return parseEntityId(ref) ?? undefined
}
