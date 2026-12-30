/** What every billing operation answers and leaves in the database. Needs a real Postgres. */
import { createHmac } from 'node:crypto';
import {
  BillingService, createBillingStore, hasBillingActivity, readGuildEntitlement, type BillingEnv,
} from '@osutourney/billing';
import { createDb, type Database } from '@osutourney/database';
import { billingActions, entitlements } from '@osutourney/database/billing';
import { users } from '@osutourney/database/identity';
import { asc, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answersOf, stable, type Step } from './flow-recorder.fixture.js';

const url = process.env.TEST_DATABASE_URL;

const NOW = new Date('2030-03-15T12:00:00.000Z');
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000);

const env: BillingEnv = {
  PADDLE_API_KEY: 'test-key',
  PADDLE_WEBHOOK_SECRET: '',
  PADDLE_CLIENT_TOKEN: 'test_token',
  allowUnsignedWebhooks: true,
  BILLING_PRICE_DONATION: 'pri_month',
  BILLING_PRICE_GUILD_PRO_12M: 'pri_year',
  FRONTEND_URL: 'https://osutourney.test/',
  BANCHO_MAX_CONCURRENT_LOBBIES: 6,
};

async function seed(db: Database) {
  await db.execute(sql`truncate entitlements, billing_actions, users restart identity cascade`);
  await db.insert(users).values([1, 2, 3, 4].map((n) => ({
    osuId: `${100 + n}`, username: `user${n}`, discordId: n === 4 ? null : `d${n}`,
  })));
  const base = { source: 'donation', createdAt: day(-90), updatedAt: day(-10), startsAt: day(-90) };
  await db.insert(entitlements).values([
    { ...base, guild_id: 'g-active', key: 'guild:g-active', plan: 'donor', user_id: 1, expiresAt: day(20) },
    { ...base, guild_id: 'g-legacy', key: 'guild:g-legacy', plan: 'pro', expiresAt: day(20) },
    { ...base, guild_id: 'g-lapsed', key: 'guild:g-lapsed', plan: 'donor', user_id: 2, expiresAt: day(-5) },
    {
      ...base, guild_id: 'g-grace', key: 'guild:g-grace', plan: 'donor', status: 'grace', user_id: 3,
      expiresAt: day(-5), graceUntil: day(-1),
    },
    { ...base, guild_id: 'g-revoked', key: 'guild:g-revoked', plan: 'free', status: 'expired', expiresAt: day(30) },
    { ...base, guild_id: 'g-forever', key: 'guild:g-forever', plan: 'donor', user_id: 4 },
    {
      ...base, guild_id: 'g-ingrace', key: 'guild:g-ingrace', plan: 'donor', status: 'grace',
      expiresAt: day(-1), graceUntil: day(2),
    },
  ]);
  const action = { provider: 'paddle', createdAt: day(-30), updatedAt: day(-30) };
  await db.insert(billingActions).values([
    {
      ...action, user_id: 1, type: 'subscribe_donation', status: 'completed', entitlement_id: 1,
      providerActionId: 'txn_old', payload: { guild_id: 'g-active', months: 1, amountCents: 500 },
      processedAt: day(-30),
    },
    {
      ...action, user_id: 2, type: 'subscribe_donation', status: 'pending', providerActionId: 'txn_multi',
      payload: { guild_id: 'g-new', guild_ids: ['g-new', 'g-active'], months: 3 }, createdAt: day(-2),
    },
  ]);
}

describe.skipIf(!url)('billing use cases (real Postgres)', () => {
  let db: Database;
  let audits: unknown[];
  let requests: unknown[];
  let paddleDown: boolean;
  let realNow: number;

  const fetchImpl = (async (input: unknown, init?: RequestInit) => {
    requests.push({ url: String(input), method: init?.method, headers: init?.headers, body: JSON.parse(String(init?.body)) });
    if (paddleDown) return new Response('nope', { status: 500 });
    const id = `txn_${requests.length}`;
    return new Response(JSON.stringify({ data: { id, checkout: { url: `https://pay.test/${id}` } } }), { status: 200 });
  }) as typeof fetch;

  const directory = {
    isPlatformMember: async (userId: number) => userId === 1,
    isGuildStaff: async (userId: number, guildId: string) => userId === 2 && guildId === 'g-active',
    discordIdOf: async (userId: number) => (userId === 4 ? null : `d${userId}`),
  };
  const notifier = async (notice: unknown) => { audits.push({ notice: stable(notice, realNow) }); };

  const pair = () => ({ dbRead: db, dbWrite: db });
  const service = (overrides: Partial<BillingEnv> = {}, notify: typeof notifier | null = notifier) =>
    new BillingService(createBillingStore(pair()), { ...env, ...overrides }, directory, notify ?? undefined, fetchImpl);

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await db.execute(sql`drop trigger if exists billing_flow_hook on entitlements`);
    await seed(db);
    audits = [];
    requests = [];
    paddleDown = false;
    realNow = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => { vi.useRealTimers(); });

  async function rows() {
    return {
      entitlements: stable(await db.select().from(entitlements).orderBy(asc(entitlements.id)), realNow),
      billingActions: stable(await db.select().from(billingActions).orderBy(asc(billingActions.id)), realNow),
    };
  }

  async function record(steps: Step[]) {
    const answers = await answersOf(steps, realNow);
    return { answers, audits, requests: stable(requests, realNow), tables: await rows() };
  }

  const byId = <T extends { id: number }>(list: T[]) => [...list].sort((a, b) => a.id - b.id);

  it('reads what a guild is entitled to', async () => {
    const billing = service();
    const guilds = ['g-active', 'g-legacy', 'g-lapsed', 'g-grace', 'g-ingrace', 'g-revoked', 'g-forever', 'g-none', ''];
    expect(await record(guilds.flatMap((guild): Step[] => [
      [`${guild} donor`, () => billing.guildHasDonorAccess(guild)],
      [`${guild} pro`, () => billing.guildHasPro(guild)],
      [`${guild} plan`, () => billing.getGuildPlanCode(guild)],
      [`${guild} entitlement`, () => billing.getGuildEntitlement(guild)],
      [`${guild} lobbies`, () => billing.banchoConcurrentLimit(guild)],
      [`${guild} lapsed`, () => billing.donorLapsedAt(guild)],
      [`${guild} assert donor`, () => billing.assertGuildDonor(guild)],
      [`${guild} assert pro`, () => billing.assertGuildPro(guild)],
    ]).concat([
      ['default lobbies', () => service({ BANCHO_MAX_CONCURRENT_LOBBIES: undefined }).banchoConcurrentLimit('g-active')],
      ['read helper', () => readGuildEntitlement(db, 'g-legacy')],
      ['read helper none', () => readGuildEntitlement(db, 'g-none')],
      ['activity', () => hasBillingActivity(db, 1)],
      ['activity by entitlement', () => hasBillingActivity(db, 3)],
      ['no activity', () => hasBillingActivity(db, 99)],
      ['platform access', () => billing.assertGuildAccess(1, 'g-active')],
      ['staff access', () => billing.assertGuildAccess('2', 'g-active')],
      ['no access', () => billing.assertGuildAccess(3, 'g-active')],
      ['access of nobody', () => billing.assertGuildAccess('x', 'g-active')],
    ]))).toMatchSnapshot();
  });

  it('lists actions and history', async () => {
    const billing = service();
    expect(await record([
      ['mine', async () => byId(await billing.listForUser(1))],
      ['mine as string', async () => byId(await billing.listForUser('2'))],
      ['nobody', () => billing.listForUser('x')],
      ['all', async () => byId(await billing.listActions())],
      ['history', () => billing.listGuildHistory('g-active')],
      ['history of a list', () => billing.listGuildHistory('g-new')],
      ['history of none', () => billing.listGuildHistory('g-none')],
      ['history without guild', () => billing.listGuildHistory('')],
      ['me', () => billing.me(2)],
      ['me without id', () => billing.me('')],
      ['action', () => billing.getByActionId(1)],
      ['action as string', () => billing.getByActionId('2')],
      ['no action', () => billing.getByActionId(99)],
      ['bad action', () => billing.getByActionId('abc')],
    ])).toMatchSnapshot();
  });

  it('starts a checkout', async () => {
    const billing = service();
    expect(await record([
      ['no api key', () => service({ PADDLE_API_KEY: ' ' }).startSubscribe({ user_id: 1, guild_id: 'g1' })],
      ['no client token', () => service({ PADDLE_CLIENT_TOKEN: '' }).startSubscribe({ user_id: 1, guild_id: 'g1' })],
      ['no guild', () => billing.startSubscribe({ user_id: 1, guild_ids: [' '] })],
      ['no price', () => service({ BILLING_PRICE_DONATION: '', BILLING_PRICE_GUILD_PRO_12M: '' })
        .startSubscribe({ user_id: 1, guild_id: 'g1' })],
      ['no user', () => billing.startSubscribe({ user_id: 0, guild_id: 'g1' })],
      ['one month', () => billing.startSubscribe({ user_id: 1, guild_id: ' g1 ' })],
      ['several', () => billing.startSubscribe({
        user_id: 2, guild_ids: ['g1', ' g2 ', 'g1'], months: 20, clientActionKey: 'k', successPath: 'thanks',
      })],
      ['year', () => billing.startSubscribe({ user_id: 2, guild_id: 'g1', billingInterval: 'year' })],
    ])).toMatchSnapshot();
  });

  it('keeps the pending action when Paddle refuses the checkout', async () => {
    paddleDown = true;
    expect(await record([
      ['refused', () => service().startSubscribe({ user_id: 1, guild_id: 'g1' })],
    ])).toMatchSnapshot();
  });

  it('cancels, extends and writes entitlements', async () => {
    const billing = service();
    expect(await record([
      ['cancel without guild', () => billing.startCancel(1, '')],
      ['cancel without user', () => billing.startCancel('', 'g-active')],
      ['cancel nothing', () => billing.startCancel(1, 'g-none')],
      ['cancel', () => billing.startCancel(3, 'g-active')],
      ['cancel in grace', () => billing.cancel({ user_id: 2, guild_id: 'g-ingrace' })],
      ['cancel without end', () => billing.cancel({ user_id: 2, guild_id: 'g-forever' })],
      ['cancel unnamed', () => billing.cancel({ guild_id: 'g-active' })],
      ['extend no months', () => billing.forceExtend('g-active', 0)],
      ['extend running', () => billing.forceExtend('g-active', 2, 3)],
      ['extend lapsed', () => billing.forceExtend('g-lapsed', 1)],
      ['extend new', () => billing.forceExtend('g-new', 12, '1')],
      ['extend bad actor', () => billing.forceExtend('g-grace', 1, 'abc')],
      ['upsert without guild', () => billing.upsertEntitlement({ guild_id: '', plan: 'pro' })],
      ['upsert new', () => billing.upsertEntitlement({ guild_id: 'g-up', plan: 'advanced' })],
      ['upsert again keeps user', () => billing.upsertEntitlement({ guild_id: 'g-legacy', plan: 'other', expiresAt: null })],
      ['upsert clears user', () => billing.upsertEntitlement({
        guild_id: 'g-lapsed', plan: 'donor', status: 'grace', user_id: null, source: 'guild_sub',
        billingInterval: 'year', graceUntil: day(3), paymentStatus: 'paid', cancelsOn: day(4),
      })],
    ])).toMatchSnapshot();
  });

  const event = (id: string | undefined, custom_data: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    event_id: id,
    event_type: 'transaction.completed',
    data: { id: 'txn_multi', custom_data, items: [{ price_id: 'pri_year' }], ...extra },
  });

  it('applies Paddle events', async () => {
    const billing = service();
    const signed = service({ PADDLE_WEBHOOK_SECRET: 'whsec', allowUnsignedWebhooks: false });
    const body = JSON.stringify(event('evt_signed', { guild_id: 'g-signed' }, { id: 'txn_s' }));
    const h1 = createHmac('sha256', 'whsec').update(`123:${body}`).digest('hex');
    const bare = createHmac('sha256', 'whsec').update(body).digest('hex');
    expect(await record([
      ['unsigned refused', () => service({ allowUnsignedWebhooks: false }).handlePaddleWebhook(event('e0', {}))],
      ['missing signature', () => signed.handlePaddleWebhook(JSON.parse(body), undefined, body)],
      ['wrong signature', () => signed.handlePaddleWebhook(JSON.parse(body), 'ts=123;h1=00', body)],
      ['signed', () => signed.handlePaddleWebhook(JSON.parse(body), `ts=123;h1=${h1}`, body)],
      ['signed bare, repeated event', () => signed.handlePaddleWebhook(JSON.parse(body), `sha256=${bare}`, body)],
      ['our checkout', () => billing.handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: '2', months: 1 }))],
      ['repeated', () => billing.handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: '2' }))],
      ['not our checkout', () => billing.handlePaddleWebhook(
        event('evt_2', { billing_action_id: '2', guild_ids: ['g-x', 'g-y'], user_id: 3 }, { id: 'txn_other' }))],
      ['payment succeeded without record', () => billing.handlePaddleWebhook({
        event_id: 7, event_type: 'Payment.Succeeded', data: { guild_id: 'g-z', price_id: 'unknown' },
      })],
      ['no guild', () => billing.handlePaddleWebhook(event('evt_3', {}))],
      ['other type', () => billing.handlePaddleWebhook({ event_id: 'evt_4', event_type: 'subscription.created', data: {} })],
      ['no type, no id', () => billing.handlePaddleWebhook({})],
      ['no type, no id again', () => billing.handlePaddleWebhook({})],
    ])).toMatchSnapshot();
  });

  it('takes over a claim only after a minute', async () => {
    const claim = { provider: 'paddle', type: 'transaction.completed', status: 'processing', createdAt: day(-1) };
    await db.insert(billingActions).values([
      { ...claim, providerActionId: 'evt_fresh', updatedAt: new Date(NOW.getTime() - 30_000) },
      { ...claim, providerActionId: 'evt_dead', updatedAt: new Date(NOW.getTime() - 120_000) },
    ]);
    expect(await record([
      ['still being applied', () => service().handlePaddleWebhook(event('evt_fresh', { guild_id: 'g-a' }, { id: 't' }))],
      ['taken over', () => service().handlePaddleWebhook(event('evt_dead', { guild_id: 'g-b' }, { id: 't' }))],
    ])).toMatchSnapshot();
  });

  /** Makes Postgres itself act in the middle of a payment, when a given server is being granted. */
  async function onGrant(guild: string, action: 'fail' | 'finish elsewhere') {
    const body = action === 'fail'
      ? "raise exception 'grant failed';"
      : "update billing_actions set status = 'completed' where status = 'processing';";
    await db.execute(sql.raw(`create or replace function billing_flow_hook() returns trigger language plpgsql as
      $$ begin if new.guild_id = '${guild}' then ${body} end if; return new; end $$`));
    await db.execute(sql`create trigger billing_flow_hook after insert or update on entitlements
      for each row execute function billing_flow_hook()`);
  }

  it('grants all the servers of a payment or none, and frees the event', async () => {
    await onGrant('g-active', 'fail');
    const billing = service();
    const paid = () => billing.handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: 2 }));
    const answers = await answersOf([['fails on the second server', paid]], realNow);
    expect((answers[0] as [string, { error: unknown }])[1]).toHaveProperty('message');
    const after = await rows();
    await db.execute(sql`drop trigger billing_flow_hook on entitlements`);
    expect(after).toMatchSnapshot();
    expect(await billing.handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: 2 })))
      .toMatchObject({ status: 'completed' });
  });

  it('undoes its grant when another delivery finished first', async () => {
    await onGrant('g-new', 'finish elsewhere');
    expect(await record([
      ['overtaken', () => service().handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: 2 }))],
    ])).toMatchSnapshot();
    await db.execute(sql`drop trigger billing_flow_hook on entitlements`);
  });

  it('counts one event delivered many times at once a single time', async () => {
    const billing = service();
    const deliveries = await Promise.allSettled(Array.from({ length: 5 }, () =>
      billing.handlePaddleWebhook(event('evt_1', { billing_action_id: '2', user_id: 2 }))));
    const granted = deliveries.filter((one) => one.status === 'fulfilled' && !('duplicate' in one.value));
    expect(granted).toHaveLength(1);
    const { entitlements: saved, billingActions: actions } = await rows() as {
      entitlements: Array<{ guild_id: string }>; billingActions: Array<{ type: string }>;
    };
    expect(actions.filter((row) => row.type === 'ops_extend')).toHaveLength(2);
    expect(saved.filter((row) => row.guild_id === 'g-new')).toHaveLength(1);
  });

  it('stacks two payments of one server that arrive at once', async () => {
    const billing = service();
    await Promise.all(['a', 'b', 'c'].map((id) =>
      billing.handlePaddleWebhook(event(id, { guild_id: 'g-stack' }, { id, items: [{ price_id: 'pri_month' }] }))));
    const row = await readGuildEntitlement(db, 'g-stack');
    // Three months from 2030-03-15, each at least 30 days.
    expect(row?.expiresAt?.toISOString()).toBe('2030-06-15T12:00:00.000Z');
  });

  it('moves expired donations to grace and then out, telling their donor', async () => {
    const billing = service();
    await db.update(entitlements).set({ expiresAt: day(-3) }).where(sql`guild_id = 'g-forever'`);
    expect(await record([
      ['nothing due yet', () => billing.reconcileEntitlements(day(-60))],
      ['due', () => billing.reconcileEntitlements()],
      ['again', () => billing.reconcileEntitlements()],
      ['later, silent', () => service({}, null).reconcileEntitlements(day(10))],
    ])).toMatchSnapshot();
  });
});
