import { describe, expect, it } from 'vitest';
import { mapBillingPaymentRow } from '../index.js';

describe('mapBillingPaymentRow', () => {
  it('maps billing_actions with guild entitlement context', () => {
    const action = {
      id: 'a1',
      user_id: null,
      entitlement_id: 'e1',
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
    const entitlement = {
      id: 'e1',
      guild_id: 'guild-1',
      user_id: null,
      tournament_id: null,
      edition_id: null,
      key: 'guild_pro',
      plan: 'pro',
      status: 'active',
      source: 'paddle',
      paymentStatus: 'paid',
      billingInterval: 'month',
      limits: {},
      startsAt: null,
      expiresAt: new Date('2026-02-01T00:00:00.000Z'),
      graceUntil: null,
      cancelsOn: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    expect(mapBillingPaymentRow(action, entitlement)).toEqual({
      id: 'a1',
      provider: 'paddle',
      type: 'subscribe',
      status: 'completed',
      amount: 1200,
      currency: 'USD',
      providerActionId: 'txn_1',
      processedAt: action.processedAt,
      createdAt: action.createdAt,
      entitlement: {
        id: 'e1',
        guild_id: 'guild-1',
        plan: 'pro',
        status: 'active',
        paymentStatus: 'paid',
        billingInterval: 'month',
        expiresAt: entitlement.expiresAt,
      },
    });
  });

  it('allows null entitlement when action is orphaned', () => {
    const mapped = mapBillingPaymentRow({
      id: 'a2',
      user_id: null,
      entitlement_id: null,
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
    expect(mapped.entitlement).toBeNull();
  });
});
