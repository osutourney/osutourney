/** The API and the worker sync the same rounds: only a real Postgres shows a double insert. */
import { createDb } from '@osutourney/database';
import { rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { ensureDivisionRounds, createCompetitionStore } from '@osutourney/competition';
import { competitionSources } from '@osutourney/wiring';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('rounds of a division (real Postgres)', () => {
  it('are created once when synced at the same time', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
    const store = createCompetitionStore(db, competitionSources);

    const results = await Promise.all([1, 2, 3].map(() => ensureDivisionRounds(store, store, vi.fn(), 1)));

    const total = (await db.select().from(rounds)).length;
    expect(total).toBeGreaterThan(0);
    expect(results.reduce((sum, result) => sum + result.created, 0)).toBe(total);
  });
});
