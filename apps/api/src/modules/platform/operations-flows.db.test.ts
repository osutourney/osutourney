/** What every operations use case answers, audits and leaves in the database. Needs a real Postgres. */
import { createDb, type Database } from '@osutourney/database';
import { billingActions, entitlements } from '@osutourney/database/billing';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import {
  platformMembers,
  platformRequests,
  supportTicketMessages,
  supportTickets,
} from '@osutourney/database/operations';
import { tournaments } from '@osutourney/database/tournament';
import {
  OperationsService, TicketService, createOperationsStore, createTicketStore, hasOperationsActivity,
  isActivePlatformMember,
} from '@osutourney/operations';
import { asc, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answersOf, stable, type Step } from './flow-recorder.fixture.js';

const url = process.env.TEST_DATABASE_URL;

const NOW = new Date('2030-03-15T12:00:00.000Z');
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000);
const age = (offset: number) => ({ createdAt: day(offset), updatedAt: day(offset) });

async function seed(db: Database) {
  await db.execute(sql`truncate entitlements, billing_actions, tournaments, users restart identity cascade`);
  await db.insert(users).values([
    { osuId: '101', username: 'alice', discordId: 'd1', profile: { osuName: 'AliceOsu' }, ...age(-10) },
    { osuId: null, username: 'bob', discordId: 'd2', ...age(-9) },
    { osuId: '', username: 'carol', discordId: null, avatarUrl: 'av', ...age(-8) },
    { osuId: '104', username: 'dan', discordId: 'd4', ...age(-7) },
    { osuId: '105', username: 'eve', discordId: 'd5', ...age(-6) },
  ]);
  await db.insert(tournaments).values([
    { main_guild_id: 'g1', name: 'Alpha Cup', shortName: 'AC', verifiedAt: day(-1), ...age(-5) },
    { main_guild_id: 'g2', name: 'Beta Cup', shortName: 'BC', ...age(-4) },
    { main_guild_id: 'g3', name: 'Gamma', shortName: 'GM', verifiedAt: day(-1), ...age(-3) },
  ]);
  await db.insert(editions).values([
    { tournament_id: 1, index: 1, name: 'Spring', ...age(-5) },
    { tournament_id: 1, index: 2, name: 'Summer', ...age(-4) },
    { tournament_id: 2, index: 1, name: 'Winter', ...age(-3) },
  ]);
  await db.insert(platformMembers).values([
    { user_id: 1, role: 'owner' },
    { user_id: 2, role: 'support' },
    { user_id: 3, role: 'owner', active: false },
  ]);
  await db.insert(platformRequests).values([
    { user_id: 4, type: 'verify', tournament_id: 1, payload: { a: 1 }, ...age(-3) },
    { user_id: 5, type: 'guild', status: 'approved', ...age(-2) },
    { user_id: 4, type: 'guild', ...age(-1) },
  ]);
  const paid = { source: 'donation', startsAt: day(-30), ...age(-30) };
  await db.insert(entitlements).values([
    { ...paid, guild_id: 'g1', key: 'guild:g1', plan: 'donor', expiresAt: day(10), paymentStatus: 'paid', updatedAt: day(-3) },
    { ...paid, guild_id: 'g2', key: 'guild:g2', plan: 'pro', status: 'grace', graceUntil: day(1), updatedAt: day(-2) },
    { ...paid, guild_id: 'g3', key: 'guild:g3', plan: 'free', status: 'expired', updatedAt: day(-1) },
    { ...paid, guild_id: null, key: 'loose', plan: 'donor' },
  ]);
  await db.insert(billingActions).values([
    { provider: 'paddle', type: 'subscribe_donation', status: 'completed', entitlement_id: 1, amount: 500, currency: 'USD', providerActionId: 't1', processedAt: day(-2), ...age(-2) },
    { provider: 'ops', type: 'ops_extend', status: 'completed', ...age(-1) },
    { provider: 'paddle', type: 'subscribe_donation', status: 'pending', entitlement_id: 2, ...age(-3) },
  ]);
  await db.insert(supportTickets).values([
    { guild_id: 'g1', user_id: 4, subject: 'Bot offline', ...age(-3) },
    { guild_id: 'g1', user_id: 5, subject: 'Payment', category: 'billing', status: 'closed', ...age(-2) },
    { guild_id: 'g2', user_id: 4, subject: 'Other guild', ...age(-1) },
  ]);
  await db.insert(supportTicketMessages).values([
    { ticket_id: 1, user_id: 4, body: 'help', createdAt: day(-3) },
    { ticket_id: 1, user_id: 2, body: 'sure', fromSupport: true, createdAt: day(-2) },
    { ticket_id: 2, user_id: 5, body: 'why', createdAt: day(-2) },
  ]);
}

describe.skipIf(!url)('operations use cases (real Postgres)', () => {
  let db: Database;
  let audits: unknown[];
  let realNow: number;
  const audit = async (entry: unknown) => { audits.push(stable(entry, realNow)); };
  const pair = () => ({ dbRead: db, dbWrite: db });
  const operations = () => new OperationsService(createOperationsStore(pair()), audit);
  const tickets = () => new TicketService(createTicketStore(pair()), audit);

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    audits = [];
    realNow = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => { vi.useRealTimers(); });

  async function record(steps: Step[]) {
    const answers = await answersOf(steps, realNow);
    const tables: Record<string, unknown> = {};
    for (const [name, table] of Object.entries({ platformMembers, platformRequests, supportTickets, supportTicketMessages })) {
      tables[name] = stable(await db.select().from(table).orderBy(asc(table.id)), realNow);
    }
    return { answers, audits, tables };
  }

  const byId = (value: unknown) => [...(value as Array<{ id: number }>)].sort((a, b) => a.id - b.id);

  it('manages platform members', async () => {
    const service = operations();
    expect(await record([
      ['all', async () => byId(await service.listMembers())],
      ['paged', () => service.listMembers({ page: '1' })],
      ['by role', () => service.listMembers({ page: '1', role: 'owner' })],
      ['active', () => service.listMembers({ page: '1', active: 'yes' })],
      ['inactive', () => service.listMembers({ page: '1', active: 'no' })],
      ['search', () => service.listMembers({ page: '9', limit: '1', q: ' BOB ' })],
      ['member', () => service.getMember(1)],
      ['inactive member', () => service.getMember('3')],
      ['nobody', () => service.getMember('x')],
      ['is active', () => isActivePlatformMember(db, 1)],
      ['is not active', () => isActivePlatformMember(db, 3)],
      ['activity', () => hasOperationsActivity(db, 1)],
      ['activity by ticket', () => hasOperationsActivity(db, 5)],
      ['no activity', () => hasOperationsActivity(db, 99)],
      ['last owner demoted', () => service.updateMember(1, { role: 'support' }, 1)],
      ['last owner disabled', () => service.updateMember(1, { active: false }, 1)],
      ['last owner deleted', () => service.deleteMember(1, 1)],
      ['missing disabled', () => service.updateMember(99, { active: false }, 1)],
      ['missing renamed', () => service.updateMember(99, { role: 'owner' }, 1)],
      ['missing deleted', () => service.deleteMember(99, 1)],
      ['already one', () => service.createMember({ user_id: 2, role: 'support' } as never, 1)],
      ['new owner', () => service.createMember({ user_id: 4, role: 'owner' } as never, 1)],
      ['demoted', () => service.updateMember(1, { role: 'support' }, 4)],
      ['deleted', () => service.deleteMember(2, 4)],
      ['inactive owner deleted', () => service.deleteMember(3, 4)],
    ])).toMatchSnapshot();
  });

  it('decides platform requests', async () => {
    const service = operations();
    expect(await record([
      ['all', () => service.listRequests()],
      ['paged', () => service.listRequests({ page: '1', limit: '2' })],
      ['pending guild', () => service.listRequests({ page: '1', status: 'pending', type: 'guild' })],
      ['all of all', () => service.listRequests({ page: '1', status: 'all', type: 'all', q: 'verify' })],
      ['one', () => service.getRequest(1)],
      ['none', () => service.getRequest(99)],
      ['create', () => service.createRequest({ user_id: 5, type: 'verify', payload: { b: 2 } } as never)],
      ['update', () => service.updateRequest(1, { c: 3 })],
      ['update none', () => service.updateRequest(99, {})],
      ['approve', () => service.resolveRequest(1, 'approved', 1, { ok: true })],
      ['approve twice', () => service.resolveRequest(1, 'rejected', 1, {})],
      ['reject', () => service.resolveRequest(3, 'rejected', 2, { why: 'no' })],
      ['resolve none', () => service.resolveRequest(99, 'approved', 1, {})],
      ['delete', () => service.deleteRequest(2)],
      ['delete none', () => service.deleteRequest(99)],
    ])).toMatchSnapshot();
  });

  it('reports over the platform', async () => {
    const service = operations();
    const directory = (extra: Record<string, unknown>) => service.listDirectory({ q: '', limit: 2, ...extra } as never);
    const servers = (extra: Record<string, unknown>) =>
      service.listServers({ q: '', plan: 'any', limit: 20, offset: 0, ...extra } as never);
    const admin = (extra: Record<string, unknown>) =>
      service.listTournamentsAdmin({ q: '', limit: 20, offset: 0, ...extra } as never);
    expect(await record([
      ['overview', () => service.listOverview()],
      ['users', () => service.listUsersAdmin()],
      ['users page', () => service.listUsersAdmin({ page: '1', limit: '2' })],
      ['users beyond', () => service.listUsersAdmin({ page: '9', limit: '2' })],
      ['users by name', () => service.listUsersAdmin({ page: '1', q: 'AL' })],
      ['users by id', () => service.listUsersAdmin({ page: '1', q: '3' })],
      ['users linked', () => service.listUsersAdmin({ page: '1', osu: 'linked' })],
      ['users unlinked', () => service.listUsersAdmin({ page: '1', osu: 'unlinked' })],
      ['users linked by name', () => service.listUsersAdmin({ page: '1', osu: 'linked', q: 'a' })],
      ['payments', () => service.listPayments()],
      ['payments page', () => service.listPayments({ page: '2', limit: '2' })],
      ['payments by status', () => service.listPayments({ page: '1', status: 'pending' })],
      ['payments search', () => service.listPayments({ page: '1', status: 'all', q: 'OPS' })],
      ['directory', () => directory({})],
      ['directory search', () => directory({ q: ' cup ' })],
      ['directory paged', () => directory({ page: 2 })],
      ['directory per list', () => directory({ tpage: 2, epage: 1, upage: 3, q: 'a' })],
      ['servers', () => servers({})],
      ['servers window', () => servers({ limit: 1, offset: 1 })],
      ['servers premium', () => servers({ plan: 'premium', page: 1 })],
      ['servers free by status', () => servers({ plan: 'free', status: 'expired', page: 5 })],
      ['servers by guild', () => servers({ q: '2', status: 'all' })],
      ['tournaments', () => admin({})],
      ['tournaments window', () => admin({ limit: 1, offset: 1 })],
      ['tournaments page', () => admin({ page: 2, limit: 2 })],
      ['tournament by id', () => admin({ id: '2' })],
      ['tournament by id and name', () => admin({ id: '2', q: 'alpha', page: 1 })],
      ['tournaments search', () => admin({ q: 'g' })],
      ['tournaments verified', () => admin({ verified: 'yes' })],
      ['tournaments unverified page', () => admin({ verified: 'no', page: 1 })],
      ['tournaments verified search page', () => admin({ verified: 'yes', page: 3, limit: 1, q: 'a' })],
    ])).toMatchSnapshot();
  });

  it('runs support tickets', async () => {
    const service = tickets();
    expect(await record([
      ['list', () => service.list('g1')],
      ['open', () => service.list('g1', { status: 'open' })],
      ['search', () => service.list('g1', { q: ' pay ' })],
      ['paged', () => service.list('g1', { page: 2, limit: 1 })],
      ['paged search', () => service.list('g1', { page: 0, q: 'bot', status: 'open' })],
      ['get', () => service.get('g1', 1)],
      ['get of another guild', () => service.get('g2', 1)],
      ['create', () => service.create('g1', 4, { subject: 'New one', category: 'other', body: 'b' })],
      ['reply', () => service.reply('g1', 1, 2, 'done', true)],
      ['reply closed', () => service.reply('g1', 2, 2, 'x', true)],
      ['reply elsewhere', () => service.reply('g2', 1, 2, 'x', false)],
      ['same status', () => service.setStatus('g1', 1, 2, 'open')],
      ['close', () => service.setStatus('g1', 1, 2, 'closed')],
      ['reopen', () => service.setStatus('g1', 2, 2, 'open')],
      ['status elsewhere', () => service.setStatus('g2', 1, 2, 'closed')],
    ])).toMatchSnapshot();
  });
});
