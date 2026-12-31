/** Switching to a single division against a real Postgres: what moves and what is deleted. */
import { createAuditWriter } from '@osutourney/audit';
import { createDb, type Database } from '@osutourney/database';
import { lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { assignToSingleDivision, setDivisionMode } from '@osutourney/tournament';
import { assignmentRepository, divisionModeSources, isSingleDivisionEdition } from '@osutourney/wiring';
import { asc, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { divisionRepository } from '../tournament/tournament-sources.js';

const url = process.env.TEST_DATABASE_URL;

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, domain_events restart identity cascade`);
  await db.insert(users).values([{ osuId: '11', username: 'one' }, { osuId: '22', username: 'two' }]);
  await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values({
    tournament_id: 1, index: 1, name: 'First', status: 'screening', gamemode: 'osu',
    settings: { modules: { stats: false } },
  });
  await db.insert(divisions).values([
    { edition_id: 1, name: 'Main', slug: 'main', settings: { isDefault: true } },
    { edition_id: 1, name: 'Open', slug: 'open' },
  ]);
  await db.insert(rounds).values([{ division_id: 1, index: 1, name: 'Old' }, { division_id: 2, index: 1, name: 'Kept' }]);
  await db.insert(teams).values({ edition_id: 1, name: 'Red', division_id: 1 });
  await db.insert(players).values([
    { edition_id: 1, user_id: 1, team_id: 1, division_id: 1 },
    { edition_id: 1, user_id: 2, status: 'accepted' },
  ]);
  await db.insert(mappools).values({ edition_id: 1, round_id: 1, name: 'Old pool' });
  await db.insert(lobbies).values([{ edition_id: 1, round_id: 1, name: 'A' }, { edition_id: 1, division_id: 2, round_id: 2, name: 'B' }]);
  await db.insert(matches).values([{ edition_id: 1, round_id: 1, lobby_id: 1 }, { edition_id: 1, division_id: 2, round_id: 2, lobby_id: 2 }]);
}

describe.skipIf(!url)('division mode', () => {
  const db = url ? createDb(url) : (undefined as unknown as Database);
  beforeEach(() => seed(db));

  it('keeps the chosen division with everyone in it and deletes what the others held', async () => {
    const audit = createAuditWriter(db);
    await setDivisionMode(divisionRepository(db, db), divisionModeSources(db), audit,
      { edition_id: 1, multiDivision: false, keep_division_id: 2 });
    await assignToSingleDivision(assignmentRepository(db, db), audit, 1);

    expect((await db.select().from(divisions)).map((row) => [row.id, row.settings])).toEqual([[2, { isDefault: true }]]);
    expect((await db.select().from(teams)).map((row) => row.division_id)).toEqual([2]);
    expect((await db.select().from(players).orderBy(asc(players.id))).map((row) => row.division_id)).toEqual([2, 2]);
    expect((await db.select().from(rounds)).map((row) => row.name)).toEqual(['Kept']);
    expect((await db.select().from(lobbies)).map((row) => row.id)).toEqual([2]);
    expect((await db.select().from(matches)).map((row) => row.id)).toEqual([2]);
    expect((await db.select().from(mappools)).map((row) => row.round_id)).toEqual([null]);
    expect((await db.select().from(editions))[0]!.settings).toEqual({ modules: { stats: false, multiDivision: false } });
    expect(await isSingleDivisionEdition(db, 1)).toBe(true);
  });
});
