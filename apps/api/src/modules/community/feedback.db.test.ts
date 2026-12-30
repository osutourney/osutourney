/** Averages and once-only invites rest on real queries and unique indexes. Opt in with TEST_DATABASE_URL. */
import { communitySources } from './community-sources.js';
import { createDb } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { mappools } from '@osutourney/database/mappool';
import { staffMembers } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { CommunityService, createCommunityStore, sendEditionSurveys } from '@osutourney/community';
import { FeedbackPlaces } from '@osutourney/community';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('public feedback (real Postgres)', () => {
  it('averages editions, hides what is not public and surveys each user once', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate tournaments, users, comments, votes restart identity cascade`);
    await db.insert(users).values(['a', 'b', 'c'].map((name) => ({ discordId: name, username: name })));
    await db.insert(tournaments).values({ main_guild_id: '1', name: 'Cup', shortName: 'CUP' });
    await db.insert(editions).values([
      { tournament_id: 1, index: 1, name: 'One', status: 'completed' },
      { tournament_id: 1, index: 2, name: 'Two', status: 'active' },
      { tournament_id: 1, index: 3, name: 'Three', status: 'draft' },
    ]);
    await db.insert(mappools).values([
      { edition_id: 1, name: 'Public', published: true },
      { edition_id: 1, name: 'Hidden', published: false },
    ]);
    await db.insert(staffMembers).values([
      { edition_id: 1, user_id: 1, roles: ['host'] },
      { edition_id: 1, user_id: 2, roles: ['referee'] },
    ]);
    const pair = { dbRead: db, dbWrite: db };
    const community = new CommunityService(createCommunityStore(pair), {
      edition_review: { reviews: true, access: async () => ({ read: true, write: true }) },
    }, communitySources(db));
    const review = (edition: number, user: number, rating: number) => community.addComment(
      { type: 'edition_review', key: String(edition) }, user, { body: 'ok', rating },
    );
    await review(1, 1, 5);
    await review(1, 2, 5);
    await review(1, 3, 5);
    await review(2, 1, 1);

    const places = new FeedbackPlaces(communitySources(db));
    const overview = await places.overview(1, community);
    expect(overview!.rating).toEqual({ average: 3, count: 4 });
    expect(overview!.editions.map((row) => row.name)).toEqual(['Two', 'One']);
    expect(overview!.mappools.map((row) => row.name)).toEqual(['Public']);
    expect(await places.mappool(2)).toBeNull();
    expect(await places.edition(3)).toBeNull();

    const send = vi.fn(async () => {});
    const runs = await Promise.all([sendEditionSurveys(createCommunityStore(pair), communitySources(db), send), sendEditionSurveys(createCommunityStore(pair), communitySources(db), send)]);
    expect(runs.reduce((sum, run) => sum + run.invites, 0)).toBe(2);
    expect((await sendEditionSurveys(createCommunityStore(pair), communitySources(db), send)).invites).toBe(0);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('stops someone who writes too fast', async () => {
    const db = createDb(`${url!}?client_min_messages=warning`);
    const community = new CommunityService(createCommunityStore({ dbRead: db, dbWrite: db }), {
      wall: { access: async () => ({ read: true, write: true }) },
    }, communitySources(db));
    const write = () => community.addComment({ type: 'wall', key: '9' }, 3, { body: 'spam' });
    await expect((async () => { for (let i = 0; i < 12; i += 1) await write(); })())
      .rejects.toMatchObject({ code: 'COMMENT_RATE' });
  });
});
