/** Which map a score belongs to, and what the pages and seed reveals read. Needs a real Postgres. */
import { createDb, type Database } from '@osutourney/database';
import { lobbies, matches, rounds } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { beatmaps, mappools } from '@osutourney/database/mappool';
import { players, teams } from '@osutourney/database/roster';
import { divisions, tournaments } from '@osutourney/database/tournament';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { listMatchGameScores, listScheduledLobbiesBetween, readRoundEditionId, createSeedBreakdownSource, createCompetitionRepository } from '@osutourney/competition';
import { competitionSources } from '@osutourney/wiring';

const url = process.env.TEST_DATABASE_URL;

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users restart identity cascade`);
  await db.insert(users).values({ osuId: 100, username: 'alpha' });
  await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'First', settings: { a: 1 } });
  await db.insert(divisions).values({ edition_id: 1, name: 'Open', slug: 'open' });
  await db.insert(rounds).values({ division_id: 1, index: 1, name: 'Qualifiers' });
  await db.insert(teams).values({ edition_id: 1, name: 'Red' });
  await db.insert(players).values({ edition_id: 1, user_id: 1, team_id: 1 });
  // 1: pool of the round. 2: another pool of the edition, not published.
  await db.insert(mappools).values([
    { edition_id: 1, round_id: 1, name: 'Round pool', published: true },
    { edition_id: 1, name: 'Other pool' },
  ]);
  await db.insert(beatmaps).values([
    { mappool_id: 2, osuBeatmapId: 500, slot: 'HD1', index: 0, metadata: { cover: 'secret' } },
    { mappool_id: 1, osuBeatmapId: 500, slot: 'NM1', index: 0, metadata: { cover: 'open' } },
    { mappool_id: 2, osuBeatmapId: 600, slot: 'HR1', index: 1 },
  ]);
  await db.insert(lobbies).values({ edition_id: 1, round_id: 1, name: 'L1', status: 'scheduled', scheduledAt: new Date('2026-01-01T10:00:00Z') });
  await db.insert(matches).values({ edition_id: 1, round_id: 1, lobby_id: 1 });
}

describe.skipIf(!url)('pool reads (real Postgres)', () => {
  it('matches a score to its map and reads results back', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    const repo = createCompetitionRepository(db, db, competitionSources);
    const score = (index: number, osuBeatmapId: number) => repo.upsertMatchScore({
      match_id: 1, index, team_id: 1, score: 10, mods: [], won: true, details: { osuBeatmapId },
    } as never) as Promise<{ beatmap_id: number | null }>;

    // The pool of the round wins; with a pool set, a map of another one has none.
    expect((await score(0, 500)).beatmap_id).toBe(2);
    expect((await score(1, 600)).beatmap_id).toBe(3);
    await db.update(rounds).set({ settings: { mappool_id: 1 } });
    expect((await score(2, 600)).beatmap_id).toBeNull();
    await db.update(lobbies).set({ settings: { mappool_id: 2 } });
    expect((await score(3, 500)).beatmap_id).toBe(1);

    const listed = await repo.listMatchScores(1) as Array<{ index: number; osuBeatmapId: number | null }>;
    expect(listed.map((row) => [row.index, row.osuBeatmapId])).toEqual([[0, 500], [1, 600], [2, null], [3, 500]]);

    const games = (await listMatchGameScores(db, 1, competitionSources)).sort((a, b) => a.index - b.index);
    expect(games.map((row) => [row.slot, row.metadata])).toEqual([
      ['NM1', { cover: 'open' }], ['HR1', null], [null, null], ['HD1', null],
    ]);

    const rows = await createSeedBreakdownSource(db, competitionSources).editionRows(1);
    expect(rows.roundRows.map((row) => [row.round.name, row.division?.name])).toEqual([['Qualifiers', 'Open']]);
    expect(rows.playerRows.map((row) => [row.username, row.team_id])).toEqual([['alpha', 1]]);
    expect(rows.poolRows.map((row) => [row.mappool_id, row.round_id, row.slot])).toEqual([[2, null, 'HD1'], [1, 1, 'NM1'], [2, null, 'HR1']]);
    expect(await readRoundEditionId(db, 1, competitionSources)).toBe(1);
    const due = await listScheduledLobbiesBetween(db, new Date('2026-01-01T00:00:00Z'), new Date('2026-01-02T00:00:00Z'), competitionSources);
    expect(due.map((row) => [row.lobbyId, row.editionSettings])).toEqual([[1, { a: 1 }]]);
    await db.delete(lobbies).where(eq(lobbies.id, 99));
  });
});
