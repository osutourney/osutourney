import { type DivisionPoolType } from "@/features/divisions/api"
import { UNASSIGNED } from "@/lib/list-filters"

export type Row = Record<string, unknown>

export const FILTER_KEYS = ["q", "type", "view"] as const

export const rowId = (row: Row) => String(row.id ?? "")

export const memberKey = (row: Row, type: DivisionPoolType) => `${String(row.type ?? type)}:${rowId(row)}`

export const divisionOf = (row: Row) => (row.division_id == null ? UNASSIGNED : String(row.division_id))

/** Statuses a division can be moved to from its current one. */
export const NEXT_DIVISION_STATUS: Record<string, readonly string[]> = {
  pending: ["running"],
  running: ["completed"],
  completed: [],
}
