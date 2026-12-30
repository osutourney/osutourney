import { createRosterStore } from '../infrastructure/store.js';
/**
 * The automatic approval runs while staff review, so its guards live in the writes. Opt in with
 * TEST_DATABASE_URL (a `_test` database).
 */
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, screenings } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { asc, eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { Screenings } from './screenings-service.js';
import type { RosterSources } from '../sources.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('screening (real Postgres)', () => {
  it('approves only undecided players, and a revert takes the player back', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First', status: 'screening' });
    await db.insert(users).values(['a', 'b', 'c'].map((name) => ({ discordId: name, username: name })));
    await db.insert(players).values([
      { edition_id: 1, user_id: 1 },
      // Rejected directly on the player, and on the screening: both stay.
      { edition_id: 1, user_id: 2, status: 'rejected' },
      { edition_id: 1, user_id: 3 },
    ]);
    await db.insert(screenings).values({ edition_id: 1, player_id: 3, status: 'rejected' });
    const service = new Screenings(createRosterStore({ dbRead: db, dbWrite: db }), vi.fn(), {
      edition: async (id) => (await db.select().from(editions).where(eq(editions.id, id)))[0],
    } as RosterSources);
    const statuses = async () => (await db.select().from(players).orderBy(asc(players.id))).map((row) => row.status);

    await service.runAutoScreen(1);
    expect(await statuses()).toEqual(['accepted', 'rejected', 'registered']);

    const approved = (await service.listScreenings(1)).find((row) => row.player_id === 1)!;
    await service.revertScreening(approved.id);
    expect(await statuses()).toEqual(['registered', 'rejected', 'registered']);
  });
});
