/** What every community operation answers and leaves in the database. Needs a real Postgres. */
import { CommunityService, FeedbackPlaces, FollowService, meanOfEditions, sendEditionSurveys, sweepFollows,
  createCommunityStore, type CommunitySources, type FollowNotice, type SubjectPolicy } from '@osutourney/community';
import type { Database } from '@osutourney/database';
import { comments, editionSurveys, follows, followStates, surveyInvites, votes } from '@osutourney/database/community';
import { lobbies, matches } from '@osutourney/database/competition';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { mappools } from '@osutourney/database/mappool';
import { players, staffMembers, teams } from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import { asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestDb, runSteps, stable, testDatabaseUrl, watchedPair } from '../../testing/flows.fixture.js';
import { communitySources } from './community-sources.js';

const NOW = new Date('2031-05-10T12:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, comments, votes restart identity cascade`);
  await db.insert(users).values(Array.from({ length: 8 }, (_, index) => ({
    osuId: `${100 + index}`,
    username: `user${index + 1}`,
    discordId: index === 6 ? null : `d${index + 1}`,
    profile: { osuIdentity: { username: `osu${index + 1}`, avatarUrl: `a${index + 1}` } },
  })));
  await db.insert(tournaments).values([
    { main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' },
    { main_guild_id: 'g2', name: 'Closed', shortName: 'CLS', active: false },
    { main_guild_id: 'g3', name: 'Quiet', shortName: 'QT', settings: { modules: { community: false } } },
  ]);
  await db.insert(editions).values([
    { tournament_id: 1, index: 1, name: 'One', status: 'completed' },
    { tournament_id: 1, index: 2, name: 'Two', status: 'active' },
    { tournament_id: 1, index: 3, name: 'Three', status: 'draft' },
    { tournament_id: 1, index: 4, name: 'Muted', status: 'completed', settings: { modules: { community: false } } },
    { tournament_id: 2, index: 1, name: 'Gone', status: 'completed' },
    { tournament_id: 1, index: 5, name: 'Old', status: 'archived' },
  ]);
  await db.insert(mappools).values([
    { edition_id: 1, name: 'Public', published: true },
    { edition_id: 1, name: 'Hidden', published: false },
    { edition_id: 2, name: 'Second', published: true },
    { edition_id: 3, name: 'Draft', published: true },
  ]);
  await db.insert(teams).values([
    { edition_id: 2, name: 'Red' }, { edition_id: 2, name: 'Blue' }, { edition_id: 3, name: 'Draft team' },
    { edition_id: 1, name: 'First' },
  ]);
  await db.insert(players).values([
    { edition_id: 2, user_id: 2, team_id: 1 },
    { edition_id: 2, user_id: 3, team_id: 2 },
    { edition_id: 1, user_id: 4, team_id: 4 },
    { edition_id: 1, user_id: 5 },
    { edition_id: 1, user_id: 7, team_id: 4 },
  ]);
  await db.insert(staffMembers).values([
    { edition_id: 1, user_id: 1, roles: ['host'] },
    { edition_id: 1, user_id: 6, roles: ['referee'], active: false },
  ]);
}

describe.skipIf(!testDatabaseUrl)('community operations (real Postgres)', () => {
  let db: Database;
  let statements: string[];

  const policies: Record<string, SubjectPolicy> = {
    wall: { access: async (_key, userId) => ({ read: true, write: userId != null }) },
    review: { reviews: true, access: async (_key, userId) => ({ read: true, write: userId != null }) },
    staff: { access: async (_key, userId) => ({ read: userId === 1, write: userId === 1 }) },
    readonly: { access: async () => ({ read: true, write: false }) },
    edition_review: { reviews: true, access: async () => ({ read: true, write: true }) },
    mappool_review: { reviews: true, access: async () => ({ read: true, write: true }) },
  };
  const store = () => createCommunityStore(watchedPair(db, statements));
  /** User 8 is one identity no longer answers for. */
  const sources = (): CommunitySources => {
    const real = communitySources(db);
    return { ...real, people: async (ids) => (await real.people(ids)).filter((person) => person.id !== 8) };
  };
  const threads = () => new CommunityService(store(), policies, sources());
  const followService = () => new FollowService(store(), sources());
  const sweep = (send: (notice: FollowNotice) => Promise<void>, now: Date) => sweepFollows(store(), sources(), send, now);
  const surveys = (send: Parameters<typeof sendEditionSurveys>[2]) => sendEditionSurveys(store(), sources(), send);
  const places = () => new FeedbackPlaces(sources());

  beforeEach(async () => {
    db ??= openTestDb();
    statements = [];
    await seed(db);
  });

  const threadRows = async () => stable({
    comments: await db.select().from(comments).orderBy(asc(comments.id)),
    votes: await db.select().from(votes).orderBy(asc(votes.subjectType), asc(votes.subjectKey), asc(votes.user_id)),
  });

  const followRows = async () => stable({
    follows: await db.select().from(follows).orderBy(asc(follows.id)),
    states: (await db.select().from(followStates).orderBy(asc(followStates.user_id), asc(followStates.itemKey)))
      .map(({ id: _id, createdAt: _createdAt, ...state }) => state),
  });

  it('writes, edits, deletes and reads comments', async () => {
    const service = threads();
    const wall = { type: 'wall', key: '1' };
    const review = { type: 'review', key: '1' };
    const answers = await runSteps([
      ['unknown subject', () => service.addComment({ type: 'constructor', key: '1' }, 1, { body: 'x' })],
      ['unknown thread', () => service.thread({ type: 'nope', key: '1' }, 1)],
      ['hidden thread', () => service.thread({ type: 'staff', key: '1' }, 2)],
      ['empty thread', () => service.thread(wall, null)],
      ['not writable', () => service.addComment({ type: 'readonly', key: '1' }, 1, { body: 'x' })],
      ['rating outside reviews', () => service.addComment(wall, 1, { body: 'x', rating: 5 })],
      ['comment', () => service.addComment(wall, 1, { body: 'first' })],
      ['reply', () => service.addComment(wall, 2, { body: 'reply', parent_id: 1 })],
      ['reply to nothing', () => service.addComment(wall, 2, { body: 'x', parent_id: 99 })],
      ['reply elsewhere', () => service.addComment(review, 2, { body: 'x', parent_id: 1 })],
      ['other key', () => service.addComment({ type: 'wall', key: '2' }, 2, { body: 'x', parent_id: 1 })],
      ['review', () => service.addComment(review, 1, { body: 'good', rating: 5 })],
      ['second review', () => service.addComment(review, 1, { body: 'again', rating: 1 })],
      ['rated reply', () => service.addComment(review, 2, { body: 'x', rating: 2, parent_id: 3 })],
      ['other review', () => service.addComment(review, 2, { body: 'fine', rating: 4 })],
      ['unrated on reviews', () => service.addComment(review, 3, { body: 'no stars' })],
      ['unknown author', () => service.addComment(review, 8, { body: 'ghost', rating: 1 })],
      ['edit', () => service.updateComment(1, 1, { body: 'edited' })],
      ['edit missing', () => service.updateComment(99, 1, { body: 'x' })],
      ['edit by other', () => service.updateComment(1, 2, { body: 'x' })],
      ['edit anonymous thread', () => service.updateComment(1, 0, { body: 'x' })],
      ['rate a comment', () => service.updateComment(1, 1, { body: 'x', rating: 3 })],
      ['rate a reply', () => service.updateComment(2, 2, { body: 'x', rating: 3 })],
      ['rate second', () => service.updateComment(4, 1, { body: 'x', rating: 3 })],
      ['rerate', () => service.updateComment(3, 1, { body: 'better', rating: 3 })],
      ['edit review text', () => service.updateComment(3, 1, { body: 'better still' })],
      ['thread', () => service.thread(review, 1)],
      ['delete missing', () => service.deleteComment(99, 1)],
      ['delete by other', () => service.deleteComment(3, 2)],
      ['delete', () => service.deleteComment(3, 1)],
      ['delete again', () => service.deleteComment(3, 1)],
      ['edit deleted', () => service.updateComment(3, 1, { body: 'x' })],
      ['reply to deleted', () => service.addComment(review, 2, { body: 'x', parent_id: 3 })],
      ['rate after delete', () => service.updateComment(4, 1, { body: 'now rated', rating: 2 })],
      ['thread of visitor', () => service.thread(review, null)],
      ['wall', () => service.thread(wall, 2)],
      ['ratings', () => service.ratings('review', ['1', '2'])],
      ['no ratings', () => service.ratings('review', [])],
      ['reviewers', () => service.reviewers('review', ['1', '2'])],
      ['no reviewers', () => service.reviewers('review', [])],
    ], statements);
    expect({ answers, rows: await threadRows() }).toMatchSnapshot();
  });

  it('counts votes', async () => {
    const service = threads();
    const wall = { type: 'wall', key: '1' };
    await service.addComment(wall, 1, { body: 'vote me' });
    await service.addComment(wall, 1, { body: 'gone' });
    await service.deleteComment(2, 1);
    const answers = await runSteps([
      ['up', () => service.castVote(wall, 1, 1)],
      ['down', () => service.castVote(wall, 2, -1)],
      ['up too', () => service.castVote(wall, 3, 1)],
      ['changed', () => service.castVote(wall, 2, 1)],
      ['removed', () => service.castVote(wall, 1, 0)],
      ['removed twice', () => service.castVote(wall, 1, 0)],
      ['read only', () => service.castVote({ type: 'readonly', key: '1' }, 1, 1)],
      ['unknown', () => service.castVote({ type: 'nope', key: '1' }, 1, 1)],
      ['comment', () => service.castCommentVote(1, 2, -1)],
      ['missing comment', () => service.castCommentVote(99, 2, 1)],
      ['deleted comment', () => service.castCommentVote(2, 2, 1)],
      ['anonymous', () => service.castCommentVote(1, 0, 1)],
      ['summaries', () => service.summaries('wall', ['1', '2'], 3)],
      ['summaries of nobody', () => service.summaries('wall', ['1'], null)],
      ['no summaries', () => service.summaries('wall', [], 1)],
      ['thread', () => service.thread(wall, 2)],
    ], statements);
    expect({ answers, rows: await threadRows() }).toMatchSnapshot();
  });

  it('stops floods and keeps old parents of a long thread', async () => {
    const service = threads();
    const long = { type: 'wall', key: 'long' };
    const old = (index: number) => new Date(Date.UTC(2020, 0, 1, 0, 0, index));
    const row = (index: number, parent_id: number | null = null) => ({
      subjectType: 'wall', subjectKey: 'long', author_id: 1 + (index % 3), body: `c${index}`,
      parent_id, createdAt: old(index), updatedAt: old(index),
    });
    await db.insert(comments).values([row(1), row(2, 1), row(3), row(4, 2)]);
    await db.insert(comments).values(Array.from({ length: 500 }, (_, index) => row(index + 5, index === 0 ? 4 : null)));
    const answers = await runSteps([
      ['long thread', async () => {
        const thread = await service.thread(long, null);
        return { length: thread.comments.length, first: thread.comments.slice(0, 6).map((c) => [c.id, c.parent_id]) };
      }],
      ['ten a minute', async () => {
        for (let index = 0; index < 10; index += 1) await service.addComment({ type: 'wall', key: '9' }, 4, { body: 'spam' });
        return 'written';
      }],
      ['eleventh', () => service.addComment({ type: 'wall', key: '9' }, 4, { body: 'spam' })],
      ['flood before parent', () => service.addComment({ type: 'wall', key: '9' }, 4, { body: 'x', parent_id: 999 })],
      ['someone else', () => service.addComment({ type: 'wall', key: '9' }, 5, { body: 'hello' })],
    ], statements);
    expect(answers).toMatchSnapshot();
  });

  it('shows feedback places', async () => {
    const community = threads();
    const review = (type: string, key: number, user: number, rating: number) =>
      community.addComment({ type, key: String(key) }, user, { body: 'ok', rating });
    await review('edition_review', 1, 1, 5);
    await review('edition_review', 1, 2, 4);
    await review('edition_review', 2, 1, 1);
    await review('mappool_review', 1, 3, 3);
    const feedback = places();
    const answers = await runSteps([
      ['tournament', () => feedback.tournament(1)],
      ['inactive', () => feedback.tournament(2)],
      ['switched off', () => feedback.tournament(3)],
      ['missing', () => feedback.tournament(99)],
      ['edition', () => feedback.edition(1)],
      ['draft', () => feedback.edition(3)],
      ['muted', () => feedback.edition(4)],
      ['of inactive', () => feedback.edition(5)],
      ['no edition', () => feedback.edition(99)],
      ['pool', () => feedback.mappool(1)],
      ['hidden pool', () => feedback.mappool(2)],
      ['draft pool', () => feedback.mappool(4)],
      ['no pool', () => feedback.mappool(99)],
      ['overview', () => feedback.overview(1, community)],
      ['hidden overview', () => feedback.overview(2, community)],
      ['no mean', () => meanOfEditions([{ average: null, count: 0 }])],
    ], statements);
    expect(answers).toMatchSnapshot();
  });

  it('follows and unfollows', async () => {
    await db.insert(matches).values([
      { edition_id: 2, home_team_id: 1, away_team_id: 2, scheduledAt: at(180) },
      { edition_id: 2, home_team_id: 1, away_team_id: 2, status: 'completed', winnerTeamId: 1, endedAt: at(-60) },
      { edition_id: 3, home_team_id: 3, scheduledAt: at(60) },
    ]);
    const service = followService();
    const answers = await runSteps([
      ['nothing', () => service.list(1)],
      ['team', () => service.follow(1, { type: 'team', id: 1 })],
      ['team again', () => service.follow(1, { type: 'team', id: 1 })],
      ['player', () => service.follow(1, { type: 'player', id: 3 })],
      ['player without team', () => service.follow(1, { type: 'player', id: 6 })],
      ['match', () => service.follow(4, { type: 'match', id: 1 })],
      ['no player', () => service.follow(1, { type: 'player', id: 99 })],
      ['no team', () => service.follow(1, { type: 'team', id: 99 })],
      ['draft team', () => service.follow(1, { type: 'team', id: 3 })],
      ['no match', () => service.follow(1, { type: 'match', id: 99 })],
      ['draft match', () => service.follow(1, { type: 'match', id: 3 })],
      ['list', () => service.list(1)],
      ['unfollow', () => service.unfollow(1, { type: 'team', id: 1 })],
      ['unfollow nothing', () => service.unfollow(1, { type: 'team', id: 99 })],
      ['left', () => service.list(1)],
    ], statements);
    expect({ answers, rows: await followRows() }).toMatchSnapshot();
  });

  it('sweeps follows', async () => {
    await db.insert(matches).values([
      { edition_id: 2, home_team_id: 1, away_team_id: 2, scheduledAt: at(180) },
      { edition_id: 2, home_team_id: 1, away_team_id: 2, scheduledAt: at(600) },
    ]);
    const service = followService();
    await service.follow(1, { type: 'player', id: 2 });
    await service.follow(4, { type: 'match', id: 1 });
    await service.follow(7, { type: 'team', id: 2 });
    await service.follow(5, { type: 'team', id: 2 });
    const sent: unknown[] = [];
    const warnings: unknown[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((line) => { warnings.push(JSON.parse(String(line))); });
    const run = async (now: Date) => {
      sent.length = 0;
      warnings.length = 0;
      const result = await sweep(async (notice) => {
        if (notice.discordId === 'd5') throw new Error('closed DMs');
        sent.push(stable(notice));
      }, now);
      const order = (entry: unknown) => JSON.stringify([(entry as FollowNotice).userId, (entry as FollowNotice).itemKey]);
      return {
        ...result,
        notices: [...sent].sort((a, b) => order(a).localeCompare(order(b))),
        warnings: [...warnings].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      };
    };
    const after = async (change: () => PromiseLike<unknown>, now = NOW) => { await change(); return run(now); };
    const answers = await runSteps([
      ['quiet', () => run(NOW)],
      ['moved', () => after(() => db.update(matches).set({ scheduledAt: at(200) }).where(eq(matches.id, 1)))],
      ['repeated', () => run(NOW)],
      ['reminder', () => run(at(190))],
      ['unscheduled', () => after(() => db.update(matches).set({ scheduledAt: null }).where(eq(matches.id, 2)))],
      ['result', () => after(() => db.update(matches)
        .set({ status: 'completed', winnerTeamId: 1, endedAt: at(-5) }).where(eq(matches.id, 1)))],
      ['lobby', () => after(() => db.insert(lobbies).values({
        edition_id: 2, name: 'Q1', scheduledAt: at(300), settings: { team_ids: [1] },
      }))],
      ['deleted', () => after(async () => {
        await db.delete(lobbies);
        await db.delete(matches).where(eq(matches.id, 2));
      })],
      ['unfollowed', () => after(() => db.delete(follows).where(eq(follows.user_id, 4)))],
    ], statements);
    warn.mockRestore();
    expect({ answers, rows: await followRows() }).toMatchSnapshot();
  });

  it('asks once for a review of each ended edition', async () => {
    await db.insert(follows).values([
      { user_id: 2, targetType: 'team', target_id: 4 },
      { user_id: 3, targetType: 'player', target_id: 4 },
      { user_id: 8, targetType: 'match', target_id: 1 },
      { user_id: 6, targetType: 'team', target_id: 1 },
    ]);
    await db.insert(matches).values({ edition_id: 1, home_team_id: 4, status: 'completed' });
    await db.insert(editions).values(Array.from({ length: 9 }, (_, index) => ({
      tournament_id: 1, index: 10 + index, name: `Extra ${index}`, status: 'completed',
    })));
    const asked: Array<{ userId: number }> = [];
    const warnings: unknown[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((line) => { warnings.push(JSON.parse(String(line))); });
    const run = async () => {
      asked.length = 0;
      warnings.length = 0;
      const result = await surveys(async (edition, discordId, userId) => {
        if (userId === 4) throw new Error('closed DMs');
        asked.push({ ...edition, discordId, userId } as never);
      });
      return { ...result, asked: stable([...asked].sort((a, b) => a.userId - b.userId)), warnings: [...warnings] };
    };
    const state = async () => ({
      surveyed: (await db.select({ edition: editionSurveys.edition_id }).from(editionSurveys)
        .orderBy(asc(editionSurveys.edition_id))).map((row) => row.edition),
      invites: (await db.select({ edition: surveyInvites.edition_id, user: surveyInvites.user_id }).from(surveyInvites)
        .orderBy(asc(surveyInvites.edition_id), asc(surveyInvites.user_id))).map((row) => [row.edition, row.user]),
    });
    const answers = await runSteps([
      ['first batch', run], ['after first', state], ['second batch', run], ['nothing left', run], ['after all', state],
    ], statements);
    warn.mockRestore();
    expect(answers).toMatchSnapshot();
  });
});
