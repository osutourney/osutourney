/**
 * Payments of one server at the same time: only a real Postgres shows whether one overwrites
 * the other. Opt in with TEST_DATABASE_URL (a `_test` database).
 */
import { createDb } from '@osutourney/database';
import { entitlements } from '@osutourney/database/billing';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { GuildEntitlements } from './guild-entitlements.js';
import { createBillingStore } from '../infrastructure/store.js';
import { addPaidMonths } from '../domain/plans.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('concurrent donations (real Postgres)', () => {
  it('stacks every payment, the first one of a server included', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate entitlements, billing_actions restart identity cascade`);
    const service = new GuildEntitlements(createBillingStore({ dbRead: db, dbWrite: db }), {} as never, { discordIdOf: async () => null });

    const before = new Date();
    await Promise.all([1, 2, 3].map(() => service.forceExtend('guild-1', 1)));

    const [row] = await db.select().from(entitlements).where(eq(entitlements.guild_id, 'guild-1'));
    const expected = addPaidMonths(addPaidMonths(addPaidMonths(before, 1), 1), 1);
    expect(Math.abs(row!.expiresAt!.getTime() - expected.getTime())).toBeLessThan(60_000);
  });
});
