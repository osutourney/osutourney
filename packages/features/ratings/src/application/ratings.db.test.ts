/** The rebuild and the profile rest on real joins and sums. Opt in with TEST_DATABASE_URL. */
import { createDb } from '@osutourney/database';
import { matches, matchScores, playerScores } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ProfileReads } from '../infrastructure/profiles.js';
import { rebuildRatings } from '../infrastructure/rebuild.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('ratings (real Postgres)', () => {
  it('rebuilds from match history and reads a profile', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(users).values(['a', 'b'].map((name) => ({ discordId: name, osuId: name, username: name })));
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'One', status: 'completed' });
    await db.insert(teams).values([{ edition_id: 1, name: 'Red' }, { edition_id: 1, name: 'Blue' }]);
    await db.insert(players).values([{ edition_id: 1, user_id: 1, team_id: 1 }, { edition_id: 1, user_id: 2, team_id: 2 }]);
    const now = new Date();
    await db.insert(matches).values({
      edition_id: 1, home_team_id: 1, away_team_id: 2, winner_team_id: 1, status: 'completed', endedAt: now,
    });
    await db.insert(matchScores).values([{ match_id: 1, index: 0, team_id: 1 }, { match_id: 1, index: 0, team_id: 2 }]);
    await db.insert(playerScores).values([
      { match_score_id: 1, player_id: 1, score: 900_000, accuracy: 985_000 },
      { match_score_id: 2, player_id: 2, score: 700_000 },
    ]);
    const pair = { dbRead: db, dbWrite: db };

    expect(await rebuildRatings(pair, now)).toEqual({ players: 2, matches: 1 });
    expect(await rebuildRatings(pair, now)).toEqual({ players: 2, matches: 1 });

    const reads = new ProfileReads(db, () => now);
    const board = await reads.leaderboard({ period: 'all', page: 1, limit: 10 });
    expect(board.items.map((row) => [row.username, row.rank, row.wins])).toEqual([['a', 1, 1], ['b', 2, 0]]);
    const profile = await reads.profile('a');
    expect(profile.stats).toEqual({ editions: 1, maps: 1, averageScore: 900_000, averageAccuracy: 98.5 });
    expect(profile.ratings.year).toMatchObject({ rank: 1, matches: 1 });
    expect(profile.recent[0]).toMatchObject({ matchup: 'Red vs Blue', won: true });
    await expect(reads.profile('nobody')).rejects.toThrow('Player not found');
  });
});
