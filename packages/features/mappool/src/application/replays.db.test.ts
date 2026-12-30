/** Duplicates are refused by the database. Opt in with TEST_DATABASE_URL. */
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { mappoolSuggestions } from '@osutourney/database/mappool';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { createMappoolStore } from '../infrastructure/store.js';
import { osrFile } from '../domain/osr.fixture.js';
import { MappoolReplays } from './replays.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('pool replays (real Postgres)', () => {
  it('keeps only replays of the map of the pool, once each', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(users).values(['a', 'b'].map((name) => ({ discordId: name, username: name })));
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.execute(sql`insert into mappools (edition_id, name) values (1, 'QF')`);
    await db.insert(mappoolSuggestions).values({ mappool_id: 1, osuBeatmapId: 101, slot: 'NM1' });
    const put = vi.fn(async () => {});
    const replays = new MappoolReplays(
      createMappoolStore({ dbRead: db, dbWrite: db }, async () => false), { put, publicUrl: (path) => `/uploads/${path}`, delete: async () => {} }, async () => {},
      async () => 'a'.repeat(32),
      { profiles: async () => [], editionGamemodes: async () => new Map([[1, 'osu']]), staffMember: async () => undefined },
    );

    const added = await replays.add(1, 101, osrFile({}), 1);
    expect(added).toMatchObject({ accuracy: 100, playerName: 'player', uploaded_by: 1 });
    expect(added.url).toMatch(/^\/uploads\/replays\/1\/[0-9a-f-]{36}\.osr$/);
    await expect(replays.add(1, 101, osrFile({}), 2)).rejects.toMatchObject({ code: 'REPLAY_DUPLICATE' });
    await expect(replays.add(1, 101, osrFile({ md5: 'c'.repeat(32) }), 1)).rejects.toMatchObject({ code: 'REPLAY_MAP_MISMATCH' });
    await expect(replays.add(1, 101, osrFile({ mode: 3 }), 1)).rejects.toMatchObject({ code: 'REPLAY_MODE_MISMATCH' });
    await expect(replays.add(1, 999, osrFile({}), 1)).rejects.toThrow('not in this pool');
    await expect(replays.remove(1, added.id, 2, false)).rejects.toThrow('Only its uploader');
    await replays.remove(1, added.id, 2, true);
    expect(await replays.list(1, 101)).toEqual([]);
  });
});
