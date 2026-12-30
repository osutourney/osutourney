export type DonationHistoryRow = {
  id: number;
  type: string;
  status: string;
  /** Amount in cents, when known. */
  amountCents: number | null;
  currency: string | null;
  months: number | null;
  provider: string;
  createdAt: Date | null;
  processedAt: Date | null;
};

type ActionRow = {
  id: number;
  type: string;
  status: string;
  amount: number | null;
  currency: string | null;
  provider: string;
  payload: unknown;
  createdAt?: Date | null;
  processedAt: Date | null;
};

function payloadNumber(payload: unknown, key: string): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Public shape of a billing action: no payload, no checkout URLs, no user ids. */
export function toDonationHistoryRow(row: ActionRow): DonationHistoryRow {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    amountCents: row.amount ?? payloadNumber(row.payload, 'amountCents'),
    currency: row.currency,
    months: payloadNumber(row.payload, 'months'),
    provider: row.provider,
    createdAt: row.createdAt ?? null,
    processedAt: row.processedAt,
  };
}
