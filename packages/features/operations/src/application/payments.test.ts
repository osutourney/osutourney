import { describe, expect, it } from 'vitest';
import { mapBillingPaymentRow } from '../index.js';

describe('mapBillingPaymentRow', () => {
  it('maps billing_actions with the tournament it was for', () => {
    const action = {
      id: 1,
      user_id: null,
      entitlement_id: null,
      tournament_id: 9,
      provider: 'paddle',
      providerActionId: 'txn_1',
      type: 'subscribe',
      status: 'completed',
      amount: 1200,
      currency: 'USD',
      payload: {},
      error: null,
      processedAt: new Date('2026-01-02T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    const tournament = { id: 9, name: 'Cup' };
    expect(mapBillingPaymentRow(action, tournament)).toEqual({
      id: 1,
      provider: 'paddle',
      type: 'subscribe',
      status: 'completed',
      amount: 1200,
      currency: 'USD',
      providerActionId: 'txn_1',
      processedAt: action.processedAt,
      createdAt: action.createdAt,
      tournament,
    });
  });

  it('allows no tournament when action is orphaned', () => {
    const mapped = mapBillingPaymentRow({
      id: 2,
      user_id: null,
      entitlement_id: null,
      tournament_id: null,
      provider: 'manual',
      providerActionId: null,
      type: 'adjust',
      status: 'pending',
      amount: null,
      currency: null,
      payload: {},
      error: null,
      processedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }, null);
    expect(mapped.tournament).toBeNull();
  });
});
