import type { TournamentLicenseView } from '@osutourney/contracts';

type ActionRow = {
  id: number;
  status: string;
  payload: unknown;
  createdAt?: Date | null;
};

function payloadNumber(payload: unknown, key: string): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Public shape of a purchase: no payload, no checkout URLs, no user ids. */
export function toPurchaseRow(row: ActionRow): TournamentLicenseView['purchases'][number] {
  return {
    id: row.id,
    status: row.status,
    editions: payloadNumber(row.payload, 'editions'),
    amountCents: payloadNumber(row.payload, 'amountCents'),
    createdAt: row.createdAt?.toISOString() ?? null,
  };
}
