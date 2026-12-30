import { createRosterStore } from '../infrastructure/store.js';
/** Two hosts removing each other at once: only a real Postgres shows whether one stays. */
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { staffMembers } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { StaffRegistry } from './staff-registry.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('hosts of an edition (real Postgres)', () => {
  it('keeps one when both are removed at once', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.insert(users).values(['a', 'b'].map((name) => ({ discordId: name, username: name })));
    await db.insert(staffMembers).values([1, 2].map((user_id) => ({ edition_id: 1, user_id, roles: ['host'] })));
    const registry = new StaffRegistry(createRosterStore({ dbRead: db, dbWrite: db }), vi.fn(), {} as never);

    const results = await Promise.allSettled([registry.setStaffStatus(1, false, 2), registry.setStaffStatus(2, false, 1)]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await db.select().from(staffMembers).where(eq(staffMembers.active, true))).toHaveLength(1);
  });
});
