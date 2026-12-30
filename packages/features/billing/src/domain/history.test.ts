import { describe, expect, it } from 'vitest';
import { toPurchaseRow } from './history.js';

describe('toPurchaseRow', () => {
  it('shows what was bought without leaking the payload', () => {
    const row = toPurchaseRow({
      id: 4,
      status: 'completed',
      payload: { editions: 3, amountCents: 1500, checkoutUrl: 'https://pay', tournament_id: 9 },
      createdAt: new Date('2026-05-01T00:00:00Z'),
    });
    expect(row).toEqual({
      id: 4, status: 'completed', editions: 3, amountCents: 1500, createdAt: '2026-05-01T00:00:00.000Z',
    });
  });
});
