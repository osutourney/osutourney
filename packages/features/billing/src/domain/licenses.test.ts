import { describe, expect, it } from 'vitest';
import { firstPaddleItem, licenseToOpen, lobbiesFor, packOfPriceId } from './licenses.js';

describe('licenseToOpen', () => {
  it('uses the free slots of the year before any credit', () => {
    expect(licenseToOpen(0, 5)).toBe('free');
    expect(licenseToOpen(1, 0)).toBe('free');
  });

  it('spends a credit once the free slots are taken, and stops without one', () => {
    expect(licenseToOpen(2, 1)).toBe('full');
    expect(licenseToOpen(2, 0)).toBeNull();
  });
});

describe('lobbiesFor', () => {
  it('gives a licensed edition more lobbies, within the installation cap', () => {
    expect(lobbiesFor('free', 4)).toBe(2);
    expect(lobbiesFor('legacy', 4)).toBe(2);
    expect(lobbiesFor(undefined, 4)).toBe(2);
    expect(lobbiesFor('full', 4)).toBe(4);
    expect(lobbiesFor('full', 1)).toBe(1);
  });
});

describe('paddle prices', () => {
  const env = { BILLING_PRICE_EDITION_3: 'pri_3' };

  it('finds the pack of a paid price', () => {
    const item = firstPaddleItem({ items: [{ price: { id: 'pri_3' }, quantity: 2 }] });
    expect(item).toEqual({ priceId: 'pri_3', quantity: 2 });
    expect(packOfPriceId(item.priceId, env)?.editions).toBe(3);
  });

  it('matches nothing without a configured price', () => {
    expect(packOfPriceId(undefined, env)).toBeUndefined();
    expect(packOfPriceId('pri_other', env)).toBeUndefined();
    expect(packOfPriceId('', {})).toBeUndefined();
  });
});
