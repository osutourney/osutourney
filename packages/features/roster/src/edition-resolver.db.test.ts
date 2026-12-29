/**
 * Ids computed in SQL reach the code as text unless they are mapped, and the guards compare them
 * with numbers. Only a real Postgres shows it. Opt in with TEST_DATABASE_URL (a `_test` database).
 */
import { bracketNodes, brackets, createDb, divisions, editions, rounds, tournaments } from '@osutourney/database';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { EditionResolverService } from './edition-resolver.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('edition of a resource (real Postgres)', () => {
  it('is a number for rounds, brackets and nodes', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(tournaments).values({ guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First' });
    await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
    const [round] = await db.insert(rounds).values({ division_id: 1, index: 0, name: 'Final' }).returning();
    const [bracket] = await db.insert(brackets).values({ division_id: 1, name: 'B', type: 'single_elimination' }).returning();
    const [node] = await db.insert(bracketNodes).values({ bracket_id: bracket!.id, index: 0 }).returning();

    const resolver = new EditionResolverService({ dbRead: db, dbWrite: db });
    expect(await resolver.resolveResource('round', round!.id)).toBe(1);
    expect(await resolver.resolveResource('bracket', bracket!.id)).toBe(1);
    expect(await resolver.resolveResource('node', node!.id)).toBe(1);
  });
});
