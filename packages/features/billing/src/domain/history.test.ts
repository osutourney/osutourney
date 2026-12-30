import { describe, expect, it } from 'vitest';
import { toDonationHistoryRow } from './history.js';

const base = {
  id: 7,
  type: 'subscribe_donation',
  status: 'completed',
  amount: null,
  currency: null,
  provider: 'paddle',
  payload: { months: 3, amountCents: 1500, checkoutUrl: 'https://secret' },
  createdAt: new Date('2026-01-01T00:00:00Z'),
  processedAt: null,
};

describe('toDonationHistoryRow', () => {
  it('falls back to the payload amount and months', () => {
    const row = toDonationHistoryRow(base);
    expect(row.amountCents).toBe(1500);
    expect(row.months).toBe(3);
  });

  it('prefers the stored amount', () => {
    expect(toDonationHistoryRow({ ...base, amount: 500, currency: 'USD' })).toMatchObject({
      amountCents: 500,
      currency: 'USD',
    });
  });

  it('does not leak the raw payload', () => {
    expect(toDonationHistoryRow(base)).not.toHaveProperty('payload');
  });

  it('tolerates an empty payload', () => {
    expect(toDonationHistoryRow({ ...base, payload: null })).toMatchObject({
      amountCents: null,
      months: null,
    });
  });
});
