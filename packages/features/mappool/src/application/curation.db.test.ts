/** Slots and history rest on a lock and on real queries over results. Opt in with TEST_DATABASE_URL. */
import { wasMapPlayed } from '@osutourney/competition';
import { createDb } from '@osutourney/database';
import { matches } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps } from '@osutourney/database/mappool';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { removeFromPool, takeSlot } from './curation.js';
import { createMappoolStore } from '../infrastructure/store.js';
import { MappoolSuggestions } from './suggestions.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('pool curation (real Postgres)', () => {
  it('keeps one map per slot and never loses a played one', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(users).values({ discordId: 'a', username: 'a' });
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.execute(sql`insert into mappools (edition_id, name) values (1, 'QF')`);
    const pool = 1;
    const store = createMappoolStore({ dbRead: db, dbWrite: db }, wasMapPlayed);
    const suggestions = new MappoolSuggestions(store, async () => {}, async () => ({}), { profiles: async () => [] });
    const [first, second] = await Promise.all([101, 102].map((osuBeatmapId) =>
      suggestions.add(pool, { osuBeatmapId, slot: 'NM1', mods: [] }, 1)));
    const inPool = () => db.select().from(beatmaps).where(sql`${beatmaps.mappool_id} = ${pool}`);

    // Two people selecting for one slot at once: one gets it, the other is asked to confirm.
    const race = await Promise.allSettled([first!, second!].map((row) => suggestions.select(pool, row.id, { replace: false })));
    expect(race.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const [original] = await inPool();

    // Banned in a draft: from now on it takes a reason to leave.
    await db.insert(matches).values({ edition_id: 1, result: { bans: [{ beatmap_id: String(original!.id) }] } });
    expect(await wasMapPlayed(db, original!.id)).toBe(true);
    await expect(store.pools.lock(pool, (tx) => takeSlot(tx, pool, 'nm1', { replace: true })))
      .rejects.toMatchObject({ code: 'BEATMAP_PLAYED' });

    const replaced = await suggestions.select(pool, second!.id, { replace: true, reason: 'broken map' });
    expect((await inPool()).map((map) => map.id)).toEqual([replaced.id]);
    const [retired] = await db.select().from(beatmaps).where(sql`${beatmaps.id} = ${original!.id}`);
    expect(retired).toMatchObject({ mappool_id: null, retired_from_mappool_id: pool, retiredReason: 'broken map' });

    // One nobody played is simply deleted.
    expect(await store.pools.lock(pool, (tx) => removeFromPool(tx, replaced, undefined))).toBe('deleted');
    expect(await suggestions.list(pool)).toHaveLength(2);
  });
});
