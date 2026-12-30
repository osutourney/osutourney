/** Licenses of a tournament against the database: slots, credits, purchases. Needs a real Postgres. */
import { BillingService, createBillingStore, hasBillingActivity, type BillingEnv } from '@osutourney/billing';
import { createDb, type Database } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { tournaments } from '@osutourney/database/tournament';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

const env: BillingEnv = {
  PADDLE_API_KEY: 'test-key',
  PADDLE_WEBHOOK_SECRET: '',
  PADDLE_CLIENT_TOKEN: 'test_token',
  allowUnsignedWebhooks: true,
  BILLING_PRICE_EDITION_1: 'pri_one',
  BILLING_PRICE_EDITION_3: 'pri_three',
  FRONTEND_URL: 'https://osutourney.test/',
  BANCHO_MAX_CONCURRENT_LOBBIES: 6,
};

async function seed(db: Database) {
  await db.execute(sql`truncate license_credits, edition_licenses, billing_actions, editions, tournaments, users restart identity cascade`);
  await db.insert(users).values({ osuId: '101', username: 'host', discordId: 'd1' });
  await db.insert(tournaments).values([1, 2].map((n) => ({ name: `Cup ${n}`, shortName: `cup${n}`, owner_user_id: 1 })));
  await db.insert(editions).values([1, 2, 3, 4].map((n) => ({ tournament_id: 1, index: n, name: `Edition ${n}` })));
}

describe.skipIf(!url)('tournament licenses (real Postgres)', () => {
  let db: Database;
  const fetchImpl = (async () => new Response(
    JSON.stringify({ data: { id: 'txn_1', checkout: { url: 'https://pay.test/txn_1' } } }), { status: 200 },
  )) as typeof fetch;
  const directory = { isPlatformMember: async () => false, isGuildStaff: async () => false };
  const service = () => new BillingService(createBillingStore({ dbRead: db, dbWrite: db }), env, directory, fetchImpl);
  const open = (edition_id: number) => service().openEdition({ tournament_id: 1, edition_id, user_id: 1 });
  const paid = (event: string, data: Record<string, unknown>) => service().handlePaddleWebhook(
    { event_id: event, event_type: 'transaction.completed', data },
  );

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
  });

  it('gives two free editions a year, also when both are opened at once', async () => {
    const results = await Promise.allSettled([open(1), open(2), open(3)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect((await service().summary(1)).freeUsed).toBe(2);
  });

  it('keeps the slot of a deleted edition', async () => {
    await open(1);
    await open(2);
    await db.delete(editions).where(eq(editions.id, 1));
    await expect(open(3)).rejects.toMatchObject({ code: 'LICENSE_REQUIRED' });
  });

  it('turns one payment into credits once, and spends them', async () => {
    await service().startCheckout({ user_id: 1, tournament_id: 1, pack: 'three' });
    const data = { id: 'txn_1', custom_data: { billing_action_id: '1', tournament_id: '2' } };
    await paid('evt_1', data);
    await expect(paid('evt_1', data)).resolves.toEqual({ duplicate: true });
    await paid('evt_2', data);

    // Our record names the tournament, not what the browser could write.
    expect(await service().summary(1)).toMatchObject({
      credits: 3, purchases: [{ status: 'completed', editions: 3, amountCents: 1500 }],
    });
    expect((await service().summary(2)).credits).toBe(0);

    await open(1);
    await open(2);
    await expect(open(3)).resolves.toMatchObject({ tier: 'full' });
    await service().upgradeEdition({ tournament_id: 1, edition_id: 1, user_id: 1 });
    await expect(service().lobbyLimit(1)).resolves.toBe(4);
    expect(await service().summary(1)).toMatchObject({ credits: 1, freeUsed: 1 });
    await expect(open(4)).resolves.toMatchObject({ tier: 'free' });
  });

  it('grants by the paid price when there is no checkout of ours', async () => {
    await paid('evt_9', {
      id: 'txn_other', custom_data: { tournament_id: '2' }, items: [{ price: { id: 'pri_one' }, quantity: 2 }],
    });
    expect((await service().summary(2)).credits).toBe(2);
  });

  it('logs a payment that names nothing we sell', async () => {
    await paid('evt_10', { id: 'txn_x', custom_data: { tournament_id: '1' }, items: [{ price_id: 'pri_unknown' }] });
    expect((await service().summary(1)).credits).toBe(0);
  });

  it('counts credits and licenses as billing activity of a user', async () => {
    await expect(hasBillingActivity(db, 1)).resolves.toBe(false);
    await open(1);
    await expect(hasBillingActivity(db, 1)).resolves.toBe(true);
  });
});
