/** Sharing and deleting stored sets rely on the database. Opt in with TEST_DATABASE_URL. */
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { beatmaps, mappackFiles, mappools } from '@osutourney/database/mappool';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { sweepMappacks } from './pack-sweep.js';
import { listPackFiles } from '../infrastructure/pack-reads.js';
import { packStore } from '../infrastructure/pack-store.js';
import { buildMappack } from './pack.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('mappacks (real Postgres)', () => {
  it('stores each set once and deletes it when the last pack drops it', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const client = createDb(`${url!}?client_min_messages=warning`);
    const db = { packs: packStore({ dbRead: client, dbWrite: client }) };
    await client.execute(sql`truncate tournaments, mappack_files restart identity cascade`);
    const [tournament] = await client.insert(tournaments).values({ main_guild_id: '1', name: 'T', shortName: 't' }).returning();
    const [edition] = await client.insert(editions)
      .values({ tournament_id: tournament!.id, index: 1, name: 'E' } as typeof editions.$inferInsert).returning();
    const pools = await client.insert(mappools)
      .values(['a', 'b'].map((name) => ({ edition_id: edition!.id, name }))).returning();
    await client.insert(beatmaps).values(pools.map((pool) => ({
      mappool_id: pool.id, osuBeatmapId: 100, slot: 'NM1', index: 1,
    })));
    const store = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
    const download = vi.fn(async () => new Uint8Array([0x50, 0x4b, 1]));
    const sources = { describe: async () => ({ beatmapSetId: 10, setUpdatedAt: '2020' }), download };

    for (const pool of pools) await buildMappack(db, pool.id, sources, store);
    expect(download).toHaveBeenCalledTimes(1);
    expect(await client.select().from(mappackFiles)).toHaveLength(1);
    expect(await listPackFiles(client, pools[1]!.id)).toHaveLength(1);

    const later = new Date(Date.now() + 2 * 60 * 60 * 1000);
    expect(await sweepMappacks(db, store, async () => 'pause', later)).toEqual({ dropped: 0, deleted: 0 });
    expect(await sweepMappacks(db, store, async () => 'drop', later)).toEqual({ dropped: 2, deleted: 1 });
    expect(store.delete).toHaveBeenCalledTimes(1);
    expect(await client.select().from(mappackFiles)).toHaveLength(0);
  });
});
