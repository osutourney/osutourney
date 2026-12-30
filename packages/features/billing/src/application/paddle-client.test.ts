import { describe, expect, it, vi } from 'vitest';
import { defaultPaddleApiUrl, PaddleBillingClient } from './paddle-client.js';

describe('defaultPaddleApiUrl', () => {
  it('defaults to sandbox', () => {
    expect(defaultPaddleApiUrl()).toBe('https://sandbox-api.paddle.com');
    expect(defaultPaddleApiUrl('https://api.paddle.com/')).toBe('https://api.paddle.com');
  });
});

describe('PaddleBillingClient', () => {
  it('charges one pack and names the tournament it is for', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: { id: 'txn_1', checkout: { url: 'https://buy.paddle.com/txn_1' } },
    }), { status: 200 }));
    const client = new PaddleBillingClient(
      { apiKey: 'key', apiUrl: 'https://sandbox-api.paddle.com' },
      fetchMock as unknown as typeof fetch,
    );
    await expect(client.createCheckoutTransaction({
      priceId: 'pri_3',
      tournament_id: 9,
      checkoutPageUrl: 'https://osutourney.test/es/checkout',
      user_id: 1,
      actionId: 2,
    })).resolves.toEqual({ transactionId: 'txn_1', checkoutUrl: 'https://buy.paddle.com/txn_1' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      items: [{ price_id: 'pri_3', quantity: 1 }],
      checkout: { url: 'https://osutourney.test/es/checkout' },
      custom_data: { tournament_id: '9', billing_action_id: '2' },
    });
  });
});
