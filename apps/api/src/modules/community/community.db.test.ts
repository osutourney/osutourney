/** Votes and reviews rely on the database to stay one per user. Opt in with TEST_DATABASE_URL. */
import { communitySources } from './community-sources.js';
import { createDb } from '@osutourney/database';
import { users } from '@osutourney/database/identity';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { CommunityService, createCommunityStore } from '@osutourney/community';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('threads and votes (real Postgres)', () => {
  it('keeps one vote and one review per user, and only its author deletes a comment', async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    const db = createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`truncate comments, votes, users restart identity cascade`);
    await db.insert(users).values(['a', 'b'].map((name) => ({ discordId: name, username: name })));
    const service = new CommunityService(createCommunityStore({ dbRead: db, dbWrite: db }), {
      wall: { reviews: true, access: async (_key, userId) => ({ read: true, write: userId != null }) },
    }, communitySources(db));
    const subject = { type: 'wall', key: '1' };

    await Promise.all([2, 4].map((rating) => service.addComment(subject, 1, { body: 'review', rating })));
    await Promise.all([1, 1].map(() => service.castVote(subject, 1, 1)));
    expect(await service.castVote(subject, 2, -1)).toMatchObject({ up: 1, down: 1, approval: 50, mine: -1 });

    const review = (await service.thread(subject, 1)).comments.find((comment) => comment.rating != null);
    expect((await service.thread(subject, 1)).rating.count).toBe(1);
    // Writing again keeps both comments: only the first one carries the stars.
    expect((await service.thread(subject, 1)).comments).toHaveLength(2);
    const plain = (await service.thread(subject, 1)).comments.find((comment) => comment.rating == null)!;
    await expect(service.updateComment(plain.id, 1, { body: 'x', rating: 5 })).rejects.toThrow('already reviewed');
    await service.updateComment(review!.id, 1, { body: 'edited', rating: 3 });
    expect((await service.thread(subject, 1)).rating).toEqual({ average: 3, count: 1 });
    await service.deleteComment(plain.id, 1);
    await service.addComment(subject, 2, { body: 'answer', parent_id: review!.id });
    await expect(service.deleteComment(review!.id, 2)).rejects.toThrow('Only its author');
    await service.deleteComment(review!.id, 1);

    const visitor = await service.thread(subject, null);
    expect(visitor.comments.map((comment) => comment.body).filter(Boolean)).toEqual(['answer']);
    expect(visitor.rating).toEqual({ average: null, count: 0 });
    await expect(service.addComment(subject, 1, { body: 'x', parent_id: 999 })).rejects.toThrow('not found');
    await expect(service.thread({ type: 'constructor', key: '1' }, 1)).rejects.toThrow('Unknown subject');
  });
});
