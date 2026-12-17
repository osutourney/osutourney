import { describe, expect, it } from 'vitest';
import {
  IntervalMonth,
  IntervalYear,
  PlanDonor,
  addBillingPeriod,
  expiredEntitlementIds,
  normalizeGuildPlan,
  planRank,
  proPriceCentsForGuilds,
  proPriceUSD,
  needsCustomCheckoutAmount,
} from './index.js';

describe('entitlement reconciliation', () => {
  it('selects active rows entering grace and grace rows that expired', () => {
    const now = new Date('2026-01-02T00:00:00Z');
    expect(expiredEntitlementIds([
      { id: 1, status: 'active', expiresAt: new Date('2026-01-01T00:00:00Z') },
      { id: 2, status: 'active', expiresAt: new Date('2026-02-01T00:00:00Z') },
      { id: 3, status: 'cancelled', expiresAt: new Date('2026-01-01T00:00:00Z') },
      { id: 4, status: 'active', expiresAt: null },
      { id: 5, status: 'grace', expiresAt: null, graceUntil: new Date('2026-01-01T00:00:00Z') },
      { id: 6, status: 'grace', expiresAt: null, graceUntil: new Date('2026-02-01T00:00:00Z') },
    ], now)).toEqual({
      enterGrace: [1],
      graceExpired: [5],
    });
  });
});

describe('guild plans prepaid', () => {
  it('ranks donor above free', () => {
    expect(normalizeGuildPlan('pro')).toBe(PlanDonor);
    expect(planRank('pro')).toBe(1);
    expect(planRank('free')).toBe(0);
  });

  it('prices prepaid months and multi-server discounts', () => {
    expect(proPriceUSD(1)).toBe(10);
    expect(proPriceUSD(3)).toBe(25);
    expect(proPriceUSD(6)).toBe(45);
    expect(proPriceUSD(12)).toBe(80);
    expect(proPriceCentsForGuilds(1, 1)).toBe(1000);
    expect(proPriceCentsForGuilds(1, 2)).toBe(2000);
    // 3rd server 10% off: 10+10+9 = 29
    expect(proPriceCentsForGuilds(1, 3)).toBe(2900);
    expect(needsCustomCheckoutAmount(1, 3)).toBe(true);
    expect(needsCustomCheckoutAmount(3, 1)).toBe(false);
  });

  it('adds month and year billing periods', () => {
    const from = new Date('2026-01-15T12:00:00Z');
    expect(addBillingPeriod(from, IntervalMonth).toISOString()).toBe('2026-02-15T12:00:00.000Z');
    expect(addBillingPeriod(from, IntervalYear).toISOString()).toBe('2027-01-15T12:00:00.000Z');
  });
});
