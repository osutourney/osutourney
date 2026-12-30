import { describe, expect, it, vi } from 'vitest';
import type { DbPair } from '@osutourney/database';
import { BillingService, createBillingStore, type BillingEnv } from '../index.js';
import { FREE_BANCHO_CONCURRENT_LOBBIES, PlanDonor } from './plans.js';

const nobody = { isPlatformMember: async () => false, isGuildStaff: async () => false, discordIdOf: async () => null };

const env: BillingEnv = {
  PADDLE_API_KEY: 'test-key',
  PADDLE_WEBHOOK_SECRET: '',
  PADDLE_CLIENT_TOKEN: 'test_token',
  allowUnsignedWebhooks: true,
  BILLING_PRICE_DONATION: 'pri_donation',
  FRONTEND_URL: 'https://osutourney.test',
  BANCHO_MAX_CONCURRENT_LOBBIES: 4,
};

function serviceWithDb(db: unknown, notifier = vi.fn(), fetchImpl?: typeof fetch) {
  return {
    service: new BillingService(createBillingStore(db as DbPair), env, nobody, notifier, fetchImpl),
    notifier,
  };
}

describe('billing donor mode', () => {
  it('startSubscribe creates a Paddle checkout and pending action', async () => {
    const returning = vi.fn(async () => [{ id: 11, payload: { guild_id: 'g1' } }]);
    const values = vi.fn(() => ({ returning }));
    const insert = vi.fn(() => ({ values }));
    const updateReturning = vi.fn(async () => [{
      id: 11,
      payload: { guild_id: 'g1', checkoutUrl: 'https://pay.paddle.test/tx' },
    }]);
    const updateSet = vi.fn(() => ({
      where: () => ({ returning: updateReturning }),
    }));
    const update = vi.fn(() => ({ set: updateSet }));
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        data: { id: 'txn_1', checkout: { url: 'https://pay.paddle.test/tx' } },
      }),
    })) as unknown as typeof fetch;

    const { service } = serviceWithDb({ dbRead: {}, dbWrite: { insert, update } }, vi.fn(), fetchImpl);
    const result = await service.startSubscribe({
      user_id: 5,
      guild_id: 'g1',
      months: 3,
    });

    expect(result).toMatchObject({
      status: 'pending',
      stubMode: false,
      checkoutUrl: 'https://pay.paddle.test/tx',
      amountCents: 1500,
      months: 3,
      paddle: { clientToken: 'test_token', transactionId: 'txn_1' },
    });
    expect(insert).toHaveBeenCalled();
    // Paddle charges what we show: three units of the monthly price.
    const [, init] = vi.mocked(fetchImpl).mock.calls[0]!;
    expect(JSON.parse(String(init?.body)).items).toEqual([{ price_id: 'pri_donation', quantity: 3 }]);
  });

  it('guildHasDonorAccess follows active entitlement rows', async () => {
    const future = new Date(Date.now() + 86_400_000);
    const limit = vi.fn(async () => [{
      id: 1,
      guild_id: 'g1',
      plan: PlanDonor,
      status: 'active',
      expiresAt: future,
    }]);
    const where = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    const { service } = serviceWithDb({ dbRead: { select }, dbWrite: {} });

    await expect(service.guildHasDonorAccess('g1')).resolves.toBe(true);
    await expect(service.getGuildPlanCode('g1')).resolves.toBe(PlanDonor);
    await expect(service.banchoConcurrentLimit('g1')).resolves.toBe(4);
  });

  it('free guilds get a single Bancho lobby', async () => {
    const limit = vi.fn(async () => []);
    const where = vi.fn(() => ({ limit }));
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    const { service } = serviceWithDb({ dbRead: { select }, dbWrite: {} });
    await expect(service.guildHasDonorAccess('g1')).resolves.toBe(false);
    await expect(service.banchoConcurrentLimit('g1')).resolves.toBe(FREE_BANCHO_CONCURRENT_LOBBIES);
    await expect(service.assertGuildDonor('g1')).rejects.toThrow('donation_required');
  });

  /** Service whose database holds `checkout` as our own checkout record. */
  function webhookService(options: { checkout?: unknown; claimed?: boolean; env?: Partial<BillingEnv> } = {}) {
    const rows = options.checkout ? [options.checkout] : [];
    const select = vi.fn(() => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }));
    const values = vi.fn(() => ({
      onConflictDoNothing: () => ({ returning: async () => (options.claimed ? [] : [{ id: 3 }]) }),
    }));
    const dbWrite = {
      select,
      insert: vi.fn(() => ({ values })),
      update: vi.fn(() => ({
        set: (patch: { status?: string }) => ({
          // Closing the event matches its claim; taking over a stale claim matches nothing.
          where: () => Object.assign(Promise.resolve([]), { returning: async () => (patch.status ? [{ id: 3 }] : []) }),
        }),
      })),
      delete: vi.fn(() => ({ where: async () => [] })),
      transaction: vi.fn(async (work: (tx: unknown) => unknown): Promise<unknown> => work(dbWrite)),
    };
    const service = new BillingService(
      createBillingStore({ dbRead: { select }, dbWrite } as unknown as DbPair), { ...env, ...options.env }, nobody, vi.fn(),
    );
    const extend = vi.spyOn(service['entitlements'], 'forceExtend')
      .mockResolvedValue({ action: undefined, entitlement: { id: 9 } } as unknown as Awaited<ReturnType<BillingService['forceExtend']>>);
    return { service, extend, dbWrite };
  }
  const payment = (custom_data: Record<string, unknown>, price_id = 'pri_donation') => ({
    event_id: 'evt_1',
    event_type: 'transaction.completed',
    data: { id: 'txn_1', custom_data, items: [{ price_id }] },
  });

  it('a payment extends the servers and months of our checkout', async () => {
    const { service, extend } = webhookService({
      checkout: { id: 7, providerActionId: 'txn_1', payload: { guild_ids: ['g1', 'g2'], months: 3 } },
    });
    const result = await service.handlePaddleWebhook(payment({ billing_action_id: '7', user_id: '9', months: 1 }));
    expect(result).toMatchObject({ status: 'completed', entitlement_id: 9 });
    const inPayment = expect.objectContaining({ closeClaim: expect.any(Function) });
    expect(extend.mock.calls).toEqual([['g1', 3, 9, inPayment], ['g2', 3, 9, inPayment]]);
  });

  it('without our checkout the price decides, not the data sent by the browser', async () => {
    const { service, extend } = webhookService({
      checkout: { id: 7, providerActionId: 'txn_other', payload: { guild_ids: ['g1'], months: 12 } },
    });
    await service.handlePaddleWebhook(payment({ billing_action_id: '7', guild_ids: ['g1', 'g2'], months: 12 }));
    expect(extend.mock.calls).toEqual([['g1', 1, undefined, expect.objectContaining({ closeClaim: expect.any(Function) })]]);
  });

  it('counts a repeated event once', async () => {
    const { service, extend } = webhookService({ claimed: true });
    await expect(service.handlePaddleWebhook(payment({ guild_id: 'g1' }))).resolves.toEqual({ duplicate: true });
    expect(extend).not.toHaveBeenCalled();
  });

  it('asks Paddle to retry an event that is still being applied', async () => {
    const { service, extend } = webhookService({ claimed: true, checkout: { status: 'processing' } });
    await expect(service.handlePaddleWebhook(payment({ guild_id: 'g1' }))).rejects.toThrow('still being processed');
    expect(extend).not.toHaveBeenCalled();
  });

  it('frees the event when granting fails, so the retry works', async () => {
    const { service, extend, dbWrite } = webhookService();
    extend.mockRejectedValueOnce(new Error('db down'));
    await expect(service.handlePaddleWebhook(payment({ guild_id: 'g1' }))).rejects.toThrow('db down');
    expect(dbWrite.delete).toHaveBeenCalled();
  });

  it('rejects unsigned webhooks unless local development allows them', async () => {
    const { service, extend } = webhookService({ env: { allowUnsignedWebhooks: false } });
    await expect(service.handlePaddleWebhook(payment({ guild_id: 'g1' }))).rejects.toThrow('Invalid Paddle signature');
    expect(extend).not.toHaveBeenCalled();
  });
});
