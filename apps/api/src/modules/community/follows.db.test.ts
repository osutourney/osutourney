/** Following and the sweep rest on real queries over matches. Opt in with TEST_DATABASE_URL. */
import { communitySources } from './community-sources.js';
import { createDb } from '@osutourney/database';
import { lobbies, matches } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { createCommunityStore, sweepFollows, type FollowNotice } from '@osutourney/community';
import { FollowService } from '@osutourney/community';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('follows (real Postgres)', () => {
  it('tells followers only what changes, once', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users restart identity cascade`);
    await db.insert(users).values(['fan', 'star', 'viewer'].map((name) => ({ discordId: name, username: name })));
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'One', status: 'active' });
    await db.insert(teams).values([{ edition_id: 1, name: 'Red' }, { edition_id: 1, name: 'Blue' }]);
    await db.insert(players).values({ edition_id: 1, user_id: 2, team_id: 1 });
    const now = new Date();
    const later = new Date(now.getTime() + 3 * 60 * 60_000);
    await db.insert(matches).values({ edition_id: 1, home_team_id: 1, away_team_id: 2, scheduledAt: later });
    const pair = { dbRead: db, dbWrite: db };
    const service = new FollowService(createCommunityStore(pair), communitySources(db));
    await service.follow(1, { type: 'player', id: 2 });
    await service.follow(3, { type: 'match', id: 1 });
    await expect(service.follow(1, { type: 'team', id: 99 })).rejects.toThrow('Team not found');

    const sent: FollowNotice[] = [];
    const send = vi.fn(async (notice: FollowNotice) => { sent.push(notice); });
    expect((await sweepFollows(createCommunityStore(pair), communitySources(db), send, now)).sent).toBe(0);

    const moved = new Date(later.getTime() + 60_000);
    await db.update(matches).set({ scheduledAt: moved }).where(eq(matches.id, 1));
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    expect(sent.map((notice) => [notice.discordId, notice.event]).sort())
      .toEqual([['fan', 'rescheduled'], ['viewer', 'rescheduled']]);
    expect(sent[0]!.item!.matchup).toBe('Red vs Blue');

    sent.length = 0;
    await db.delete(matches);
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    expect(sent.map((notice) => notice.event)).toEqual(['cancelled', 'cancelled']);

    // A qualifier lobby lists its teams in its settings.
    sent.length = 0;
    await db.insert(lobbies).values({
      edition_id: 1, name: 'Q1', scheduledAt: new Date(now.getTime() + 5 * 60_000), settings: { team_ids: [1] },
    });
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    await sweepFollows(createCommunityStore(pair), communitySources(db), send, now);
    expect(sent.map((notice) => [notice.discordId, notice.event, notice.item!.matchup])).toEqual([['fan', 'reminder', 'Q1']]);

    await service.unfollow(1, { type: 'player', id: 2 });
    expect(await service.list(1)).toEqual([]);
  });
});
