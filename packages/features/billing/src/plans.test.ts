import { describe, expect, it } from 'vitest';
import {
  GRACE_DAYS_AFTER_EXPIRY,
  addDays,
  needsCustomCheckoutAmount,
  normalizeGuildPlan,
  proPriceCentsForGuilds,
  proPriceUSD,
  proPriceUSDForGuilds,
} from './plans.js';

describe('prepaid Pro pricing', () => {
  it('uses duration anchors', () => {
    expect(proPriceUSD(1)).toBe(10);
    expect(proPriceUSD(2)).toBe(20);
    expect(proPriceUSD(3)).toBe(25);
    expect(proPriceUSD(6)).toBe(45);
    expect(proPriceUSD(12)).toBe(80);
  });

  it('applies multi-server discount from 3rd guild', () => {
    expect(proPriceUSDForGuilds(1, 1)).toBe(10);
    expect(proPriceUSDForGuilds(1, 2)).toBe(20);
    expect(proPriceUSDForGuilds(1, 3)).toBe(29);
    expect(proPriceCentsForGuilds(1, 3)).toBe(2900);
  });

  it('flags custom checkout when multi-server discount applies', () => {
    expect(needsCustomCheckoutAmount(1, 2)).toBe(false);
    expect(needsCustomCheckoutAmount(1, 3)).toBe(true);
  });

  it('treats pro/donor as paid donor plan', () => {
    expect(normalizeGuildPlan('pro')).toBe('donor');
    expect(normalizeGuildPlan('donor')).toBe('donor');
    expect(normalizeGuildPlan('free')).toBe('free');
  });

  it('uses 3-day grace after expiry', () => {
    expect(GRACE_DAYS_AFTER_EXPIRY).toBe(3);
    const ends = new Date('2026-01-01T00:00:00Z');
    expect(addDays(ends, GRACE_DAYS_AFTER_EXPIRY).toISOString()).toBe('2026-01-04T00:00:00.000Z');
  });
});
