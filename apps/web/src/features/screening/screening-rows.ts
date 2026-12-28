import { asRecord } from '@/lib/format-record';

export type Row = Record<string, unknown>

export function appealMessagesOf(row: Row | null): Row[] {
  if (!row) return []
  const raw = row.appealMessages ?? row.appeal_messages
  if (!Array.isArray(raw)) return []
  return raw.map((item) => asRecord(item) ?? { message: String(item) })
}
