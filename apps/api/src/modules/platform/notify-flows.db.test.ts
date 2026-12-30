/** What every notification operation answers, sends and leaves in the database. Needs a real Postgres. */
import { createDb, type Database } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { jobRuns } from '@osutourney/database/jobs';
import { notifications } from '@osutourney/database/notify';
import { tournaments } from '@osutourney/database/tournament';
import {
  NotifyService, createNotificationStore, deliverDiscord, markNotificationFailed, markNotificationSent,
} from '@osutourney/notify';
import { asc, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answersOf, stable, type Step } from './flow-recorder.fixture.js';

const url = process.env.TEST_DATABASE_URL;

const NOW = new Date('2030-03-15T12:00:00.000Z');

async function seed(db: Database) {
  await db.execute(sql`truncate notifications, job_runs, tournaments, users restart identity cascade`);
  await db.insert(users).values({ osuId: '101', username: 'user1', discordId: 'd1' });
  await db.insert(tournaments).values({ main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' });
  await db.insert(editions).values({ tournament_id: 1, index: 1, name: 'E' });
}

describe.skipIf(!url)('notify use cases (real Postgres)', () => {
  let db: Database;
  let queued: unknown[];
  let sent: unknown[];
  let replies: Response[];
  let queueDown: boolean;
  let realNow: number;

  const request = (async (input: unknown, init?: RequestInit) => {
    sent.push({ url: String(input), method: init?.method, headers: init?.headers, body: JSON.parse(String(init?.body)) });
    return replies.shift() ?? new Response('{}', { status: 200 });
  }) as typeof fetch;

  const queue = {
    add: async (name: string, data: unknown, options?: unknown) => {
      if (queueDown) throw new Error('queue down');
      queued.push([name, data, options]);
    },
  };
  const settings = {
    ofEdition: async (id: number) => (id === 1 ? { language: 'en' } : null),
    ofGuild: async (guildId: string) => (guildId === 'g1' ? { language: 'en' } : undefined),
  };
  const pair = () => ({ dbRead: db, dbWrite: db });
  const service = () => new NotifyService(createNotificationStore(pair()), queue, settings);

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    queued = [];
    sent = [];
    replies = [];
    queueDown = false;
    realNow = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => { vi.useRealTimers(); });

  async function record(steps: Step[]) {
    const answers = await answersOf(steps, realNow);
    return {
      answers,
      queued: stable(queued, realNow),
      sent: stable(sent, realNow),
      tables: {
        notifications: stable(await db.select().from(notifications).orderBy(asc(notifications.id)), realNow),
        jobRuns: stable(await db.select().from(jobRuns).orderBy(asc(jobRuns.id)), realNow),
      },
    };
  }

  it('enqueues notifications', async () => {
    const notify = service();
    expect(await record([
      ['plain', () => notify.enqueueNotification('123', { content: 'hi' })],
      ['typed, for a user of an edition', () => notify.enqueueNotification('dm:d1', { type: 'x', content: 'hi' }, 1, 1)],
      ['without template', () => notify.enqueue({ channel: 'channel:5', payload: { message: 'm' } })],
      ['edition language', () => notify.enqueue({
        channel: '1', payload: {}, template: 'team_invite', edition_id: 1, user_id: 1, vars: { teamName: 'A' },
      })],
      ['guild language', () => notify.enqueue({
        channel: '1', payload: {}, template: 'team_invite', vars: { guild_id: 'g1' },
      })],
      ['default language', () => notify.enqueue({ channel: '1', payload: {}, template: 'team_invite' })],
      ['unknown edition', () => notify.enqueue({ channel: '1', payload: {}, template: 'team_invite', edition_id: 99 })],
    ])).toMatchSnapshot();
  });

  it('leaves the rows queued when the queue is down', async () => {
    queueDown = true;
    expect(await record([
      ['queue down', () => service().enqueueNotification('123', { content: 'hi' })],
    ])).toMatchSnapshot();
  });

  it('lists and marks deliveries', async () => {
    const notify = service();
    await notify.enqueueNotification('1', { content: 'a' });
    await db.execute(sql`update notifications set created_at = '2030-01-01T00:00:00Z'`);
    await notify.enqueueNotification('2', { content: 'b' });
    queued = [];
    expect(await record([
      ['list', () => notify.listNotifications()],
      ['sent', () => notify.markSent(1, 1)],
      ['failed', () => notify.markFailed(2, 2, new Error('boom'))],
      ['sent with note', () => markNotificationSent(createNotificationStore(pair()), 2, 2, 'manual')],
      ['failed by function', () => markNotificationFailed(createNotificationStore(pair()), 1, 1, 'why')],
      ['unknown', () => notify.markSent(99, 99)],
    ])).toMatchSnapshot();
  });

  it('delivers to Discord', async () => {
    const notify = service();
    for (const channel of ['111', 'dm:d1', 'http://d.test/hook', '222', '333', 'dm:d2', 'dm:d3']) {
      await notify.enqueueNotification(channel, { content: channel });
    }
    queued = [];
    const deliver = (id: number, token = 'bot-token') =>
      deliverDiscord(createNotificationStore(pair()), { event_id: 'e', notification_id: id, job_run_id: id }, token, request);
    const limited = () => new Response('', { status: 429, headers: { 'retry-after': '0' } });
    const answer = (value: Response[], run: () => unknown) => () => { replies = value; return run(); };
    expect(await record([
      ['channel', () => deliver(1)],
      ['already sent', () => deliver(1)],
      ['dm', answer([new Response('{"id":"77"}')], () => deliver(2))],
      ['webhook', () => deliver(3)],
      ['rate limited once', answer([limited()], () => deliver(4))],
      ['refused', answer([new Response('', { status: 500 })], () => deliver(5))],
      ['retried after refusal', () => deliver(5)],
      ['dm refused', answer([new Response('', { status: 403 })], () => deliver(6))],
      ['dm without channel', answer([new Response('{}')], () => deliver(6))],
      ['no token', () => deliver(7, '')],
      ['no notification', () => deliver(99)],
    ])).toMatchSnapshot();
  });
});
