import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPaddleApiUrl, PaddleBillingClient } from './paddle-client.js';
import {
  extractGuildIdFromPaddleData,
  extractPriceIdFromPaddleData,
  planFromPriceId,
} from '../domain/plans.js';

describe('defaultPaddleApiUrl', () => {
  it('defaults to sandbox', () => {
    expect(defaultPaddleApiUrl()).toBe('https://sandbox-api.paddle.com');
    expect(defaultPaddleApiUrl('https://api.paddle.com/')).toBe('https://api.paddle.com');
  });
});

describe('planFromPriceId', () => {
  const env = {
    BILLING_PRICE_GUILD_PRO: 'pri_pro_m',
    BILLING_PRICE_GUILD_PRO_3M: 'pri_pro_3',
    BILLING_PRICE_GUILD_PRO_12M: 'pri_pro_12',
  };

  it('maps known price ids to donor months', () => {
    expect(planFromPriceId('pri_pro_m', env)).toEqual({ plan: 'donor', months: 1 });
    expect(planFromPriceId('pri_pro_12', env)).toEqual({ plan: 'donor', months: 12 });
    expect(planFromPriceId('pri_pro_3', env)).toEqual({ plan: 'donor', months: 3 });
  });

  it('returns undefined for unknown ids', () => {
    expect(planFromPriceId('pri_other', env)).toBeUndefined();
  });
});

describe('paddle data extractors', () => {
  it('reads guild_id and price_id from nested shapes', () => {
    expect(extractGuildIdFromPaddleData({
      custom_data: { guild_id: 'g1' },
      items: [{ price: { id: 'pri_pro_m' } }],
    })).toBe('g1');
    expect(extractPriceIdFromPaddleData({
      items: [{ price: { id: 'pri_pro_m' } }],
    })).toBe('pri_pro_m');
  });
});

describe('PaddleBillingClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a checkout transaction with guild_ids and months', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: { id: 'txn_1', checkout: { url: 'https://buy.paddle.com/txn_1' } },
    }), { status: 200 }));
    const client = new PaddleBillingClient(
      { apiKey: 'key', apiUrl: 'https://sandbox-api.paddle.com' },
      fetchMock as unknown as typeof fetch,
    );
    await expect(client.createCheckoutTransaction({
      priceId: 'pri_pro_m',
      guild_id: 'g1',
      guild_ids: ['g1', 'g2'],
      months: 3,
      quantity: 6,
      checkoutPageUrl: 'https://osutourney.test/es/checkout',
      user_id: 1,
      actionId: 2,
    })).resolves.toEqual({
      transactionId: 'txn_1',
      checkoutUrl: 'https://buy.paddle.com/txn_1',
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      items: [{ price_id: 'pri_pro_m', quantity: 6 }],
      checkout: { url: 'https://osutourney.test/es/checkout' },
    });
  });
});
