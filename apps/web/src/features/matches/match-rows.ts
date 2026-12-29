import '@/features/site/portal-cards.css';

export type Row = Record<string, unknown>

export const idOf = (row: Row, ...keys: string[]): string | null => {
  for (const key of keys) {
    if (row[key] != null) return String(row[key])
  }
  return null
}

export const roundIdOf = (row: Row) => idOf(row, "round_id", "roundId")

export const scheduledOf = (row: Row) => idOf(row, "scheduledAt", "scheduled_at")
