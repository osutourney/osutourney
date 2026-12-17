import { describe, expect, it, vi } from 'vitest';
import type { DbPair } from '@osutourney/database';
import { BillingService, type BillingEnv } from './index.js';
import { FREE_BANCHO_CONCURRENT_LOBBIES, PlanDonor } from './plans.js';

const env: BillingEnv = {
  PADDLE_API_KEY: 'test-key',
  PADDLE_WEBHOOK_SECRET: '',
  BILLING_PRICE_DONATION: 'pri_donation',
  FRONTEND_URL: 'https://osutourney.test',
  BANCHO_MAX_CONCURRENT_LOBBIES: 4,
};

function serviceWithDb(db: unknown, notifier = vi.fn(), fetchImpl?: typeof fetch) {
  return {
    service: new BillingService(db as DbPair, env, notifier, fetchImpl),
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
      months: 1,
    });

    expect(result).toMatchObject({
      status: 'pending',
      stubMode: false,
      checkoutUrl: 'https://pay.paddle.test/tx',
      amountCents: 500,
      months: 1,
    });
    expect(insert).toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalled();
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

  it('completed webhook extends donor entitlements', async () => {
    const future = new Date(Date.now() + 86_400_000);
    const getLimit = vi.fn(async () => []);
    const getWhere = vi.fn(() => ({ limit: getLimit }));
    const getFrom = vi.fn(() => ({ where: getWhere }));
    const select = vi.fn(() => ({ from: getFrom }));

    const upsertReturning = vi.fn(async () => [{
      id: 9,
      guild_id: 'g1',
      plan: PlanDonor,
      status: 'active',
      expiresAt: future,
    }]);
    const onConflict = vi.fn(() => ({ returning: upsertReturning }));
    const values = vi.fn(() => ({ onConflictDoUpdate: onConflict, onConflictDoNothing: () => ({ returning: async () => [{ id: 3, status: 'completed' }] }), returning: async () => [{ id: 4 }] }));
    const insert = vi.fn(() => ({ values }));
    const updateSet = vi.fn(() => ({ where: () => ({ returning: async () => [] }) }));
    const update = vi.fn(() => ({ set: updateSet }));

    const { service } = serviceWithDb({ dbRead: { select }, dbWrite: { insert, update } });
    const result = await service.handlePaddleWebhook({
      event_id: 12,
      event_type: 'transaction.completed',
      data: {
        custom_data: { guild_id: 'g1', guild_ids: ['g1'], user_id: 9, months: 1 },
        items: [{ price_id: 'pri_donation' }],
      },
    });

    expect(result).toMatchObject({ status: 'completed' });
    expect(insert).toHaveBeenCalled();
  });
});
