/** What every roster use case answers and leaves in the database. Needs a real Postgres. */
import { createDb, type Database } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { jobRuns } from '@osutourney/database/jobs';
import {
  players,
  screenings,
  staffMembers,
  teamDraftPicks,
  teamDrafts,
  teamInvites,
  teams,
} from '@osutourney/database/roster';
import { tournaments } from '@osutourney/database/tournament';
import {
  EditionResolverService, RosterService, ScreeningAppealService, StaffPermissionService, TeamDraftService,
  type OsuUserFetcher, createRosterStore } from '@osutourney/roster';
import { asc, eq, getTableName, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editionSources } from './edition-sources.js';
import { rosterSources } from './roster-sources.js';

vi.mock('@osutourney/realtime', async (original) => ({
  ...await original<object>(),
  publishRealtime: vi.fn(async () => undefined),
}));

const url = process.env.TEST_DATABASE_URL;

const tiers = {
  rosterRules: {
    metric: 'rank',
    tiers: [
      { name: 'A', from: null, to: 1000, perTeam: { min: 1, max: 1 } },
      { name: 'B', from: 1001, to: null, perTeam: { min: 1, max: 2 } },
    ],
  },
};

async function seed(db: Database) {
  await db.execute(sql`truncate tournaments, users, job_runs restart identity cascade`);
  await db.insert(users).values(Array.from({ length: 10 }, (_, index) => ({
    osuId: `${100 + index}`,
    username: `user${index + 1}`,
    discordId: index === 9 ? null : `d${index + 1}`,
    countryCode: index % 2 ? 'MX' : 'CL',
    profile: { osuIdentity: { username: `osu${index + 1}`, avatarUrl: `a${index + 1}` } },
  })));
  await db.insert(tournaments).values({ main_guild_id: 'g1', name: 'Cup', shortName: 'CUP' });
  const base = { tournament_id: 1, name: 'E', gamemode: 'osu', teamSize: 2, teamRoster: 3 };
  await db.insert(editions).values([
    { ...base, index: 1, status: 'registration', teamFormationMode: 'players' },
    { ...base, index: 2, status: 'screening', teamFormationMode: 'staff', countries: ['MX', 'CL'], settings: {} },
    { ...base, index: 3, status: 'registration', teamFormationMode: 'players', teamSize: 1, teamRoster: 1 },
    { ...base, index: 4, status: 'screening', teamFormationMode: 'staff', settings: tiers },
  ]);
  await db.insert(teams).values([
    { edition_id: 1, name: 'Red', captain_id: 1 },
    { edition_id: 1, name: 'Blue', captain_id: 3 },
    { edition_id: 2, name: 'Auto A01', source: 'auto' },
  ]);
  await db.insert(players).values([
    { edition_id: 1, user_id: 1, team_id: 1, rank: 500, status: 'accepted' },
    { edition_id: 1, user_id: 2, rank: 2000 },
    { edition_id: 1, user_id: 3, team_id: 2 },
    { edition_id: 2, user_id: 1, rank: 500, status: 'accepted', team_id: 3, country: 'CL' },
    ...[2, 3, 4, 5, 6].map((user_id) => ({
      edition_id: 2, user_id, rank: user_id * 100, status: 'accepted', country: 'MX',
    })),
    { edition_id: 2, user_id: 7, rank: 900, country: 'MX' },
    { edition_id: 2, user_id: 8, rank: 900, country: 'US' },
    ...[1, 2, 3, 4, 5].map((user_id) => ({
      edition_id: 4, user_id, rank: user_id * 400, tier: user_id <= 2 ? 'A' : 'B', status: 'accepted',
    })),
  ]);
  await db.insert(staffMembers).values([
    { edition_id: 1, user_id: 4, roles: ['host'] },
    { edition_id: 1, user_id: 5, roles: ['co-host'] },
    { edition_id: 1, user_id: 6, roles: ['referee'], permissions: ['manageAll'] },
    { edition_id: 1, user_id: 7, roles: ['referee'], scopeType: 'region', regionCodes: ['MX'] },
    { edition_id: 2, user_id: 4, roles: ['host'] },
  ]);
}

const VOLATILE = new Set(['serverNow', 'endsAt', 'turnEndsAt', 'remainingSeconds', 'remainingMs', 'franchise_id']);

/** Clocks and random ids change between runs; nothing else may. */
function stable(value: unknown): unknown {
  if (value instanceof Date) return '<date>';
  if (typeof value === 'string') {
    return value
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
      .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z/g, '<date>');
  }
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [key, VOLATILE.has(key) && item != null ? '<time>' : stable(item)]));
  }
  return value;
}

describe.skipIf(!url)('roster use cases (real Postgres)', () => {
  let db: Database;
  let audits: unknown[];
  let queued: unknown[];
  const audit = async (entry: unknown) => { audits.push(entry); };
  const osu = {
    lookupUser: async (osuId: string) => ({
      username: `fresh${osuId}`, avatarUrl: `av${osuId}`, coverUrl: `cv${osuId}`, countryCode: 'PE',
      globalRank: Number(osuId), pp: 1000, badges: [],
    }),
  } as unknown as OsuUserFetcher;
  const queue = { add: async (...args: unknown[]) => { queued.push(args.slice(0, 2)); return { id: 'job-1' }; } };

  const pair = () => ({ dbRead: db, dbWrite: db });
  const roster = (notify = vi.fn(async (notice: unknown) => { audits.push({ notice }); })) =>
    new RosterService(createRosterStore(pair()), audit, rosterSources(pair()), osu, notify);

  beforeEach(async () => {
    if (!/_test(\?|$)/.test(url!)) throw new Error('TEST_DATABASE_URL must point to a *_test database');
    db ??= createDb(`${url!}?client_min_messages=warning`);
    await seed(db);
    audits = [];
    queued = [];
    vi.spyOn(Math, 'random').mockReturnValue(0.3);
  });

  /** Runs each step and notes its answer or refusal, then everything that was written. */
  async function record(steps: Array<[string, () => unknown]>) {
    const answers: unknown[] = [];
    for (const [name, run] of steps) {
      try {
        answers.push([name, stable(await run())]);
      } catch (error) {
        const failure = error as { code?: string; message: string };
        answers.push([name, { error: failure.code, message: failure.message }]);
      }
    }
    const tables: Record<string, unknown> = {};
    for (const table of [teams, players, staffMembers, teamInvites, screenings, teamDrafts, teamDraftPicks, jobRuns]) {
      const order = 'id' in table ? asc(table.id) : asc(table.number);
      tables[getTableName(table)] = stable(await db.select().from(table).orderBy(order));
    }
    tables.users = stable(await db.select({ id: users.id, profile: users.profile, avatarUrl: users.avatarUrl })
      .from(users).orderBy(asc(users.id)));
    return { answers, audits: stable(audits), queued: stable(queued), tables };
  }

  it('reads teams, players and their rosters', async () => {
    const service = roster();
    expect(await record([
      ['player', () => service.getPlayer(1)],
      ['no player', () => service.getPlayer(99)],
      ['team', () => service.getTeam(1)],
      ['me', () => service.getMeInEdition(1, 1)],
      ['me without team', () => service.getMeInEdition(1, 2)],
      ['not registered', () => service.getMeInEdition(1, 9)],
      ['players', () => service.listPlayers(1)],
      ['free players', () => service.listPlayers(1, true)],
      ['teams', () => service.listTeamsByEdition(1)],
      ['staff', () => service.listStaff(1)],
      ['manage all', () => service.hasManageAll(1, 4)],
      ['manage all by permission', () => service.hasManageAll(1, 6)],
      ['manage all of nobody', () => service.hasManageAll(1, 9)],
    ])).toMatchSnapshot();
  });

  it('registers players and lets them form teams', async () => {
    const service = roster();
    expect(await record([
      ['register', () => service.registerPlayer(1, 4)],
      ['twice', () => service.registerPlayer(1, 4)],
      ['closed', () => service.registerPlayer(2, 9)],
      ['no edition', () => service.registerPlayer(99, 4)],
      ['solo', () => service.selfRegisterPlayer(3, 5)],
      ['asks a team', () => service.selfRegisterPlayer(1, 5, { teamId: 1, timezone: 'UTC' })],
      ['other edition team', () => service.selfRegisterPlayer(3, 6, { teamId: 1 })],
      ['staff managed', () => service.selfCreateTeam(2, 6, { name: 'X' })],
      ['individual', () => service.selfCreateTeam(3, 6, { name: 'X' })],
      ['too small', () => service.selfCreateTeam(1, 6, { name: 'X' })],
      ['too big', () => service.selfCreateTeam(1, 6, { name: 'X', memberNames: ['user7', 'user8', 'user9'] })],
      ['unknown member', () => service.selfCreateTeam(1, 6, { name: 'X', memberNames: ['nobody'] })],
      ['no discord', () => service.selfCreateTeam(1, 6, { name: 'X', memberOsuIds: ['109'] })],
      ['member taken', () => service.selfCreateTeam(1, 6, { name: 'X', memberNames: ['user1'] })],
      ['creates', () => service.selfCreateTeam(1, 6, { name: 'Green', memberNames: ['osu7'], banner: 'b' })],
      ['already in one', () => service.selfCreateTeam(1, 6, { name: 'Y', memberNames: ['user8'] })],
    ])).toMatchSnapshot();
  });

  it('edits players and teams', async () => {
    const service = roster();
    expect(await record([
      ['status', () => service.updatePlayerStatus(2, 'accepted')],
      ['same status', () => service.updatePlayerStatus(2, 'accepted')],
      ['no player', () => service.updatePlayerStatus(99, 'accepted')],
      ['empty update', () => service.updatePlayer(2, {})],
      ['update', () => service.updatePlayer(2, { rank: 10, country: 'AR', profile: { note: 1 } })],
      ['join by update', () => service.updatePlayer(2, { team_id: 1 })],
      ['other edition', () => service.updatePlayer(2, { team_id: 3 })],
      ['no team', () => service.updatePlayer(2, { team_id: 99 })],
      ['no tier', () => service.updatePlayer(2, { tier: 'Z' })],
      ['create team', () => service.createTeam({ edition_id: 1, name: 'New', icon: 'i', source: 'staff', status: 'active' })],
      ['assign', () => service.assignToTeam(3, 4)],
      ['same team', () => service.assignToTeam(3, 4)],
      ['only if free', () => service.assignToTeam(1, 4, false, { onlyIfFree: true })],
      ['forced without reason', () => service.assignToTeam(1, 4, true, { force: true })],
      ['forced', () => service.assignToTeam(1, 4, true, { force: true, reason: 'sub' })],
      ['wrong edition', () => service.assignToTeam(4, 1)],
      ['release', () => service.releaseFromTeam(1)],
      ['release free', () => service.releaseFromTeam(1)],
      ['update team', () => service.updateTeam(4, { name: 'Renamed' })],
      ['empty team update', () => service.updateTeam(4, {})],
      ['delete', () => service.deleteTeam(4)],
      ['delete missing', () => service.deleteTeam(4)],
    ])).toMatchSnapshot();
  });

  it('enforces the roster size', async () => {
    const service = roster();
    expect(await record([
      ['second', () => service.assignToTeam(2, 1)],
      ['register', () => service.registerPlayer(1, 4)],
      ['third', () => service.assignToTeam(20, 1)],
      ['register more', () => service.registerPlayer(1, 5)],
      ['full', () => service.assignToTeam(21, 1)],
      ['full by update', () => service.updatePlayer(21, { team_id: 1 })],
    ])).toMatchSnapshot();
  });

  it('handles invites', async () => {
    const service = roster();
    expect(await record([
      ['not captain', () => service.invitePlayer(1, 2, 'user4')],
      ['self', () => service.invitePlayer(1, 1, 'user1')],
      ['taken', () => service.invitePlayer(1, 1, 'user3')],
      ['invite', () => service.invitePlayer(1, 1, 'user4')],
      ['again', () => service.invitePlayer(1, 1, 'user4')],
      ['mine as player', () => service.listMyInvites(1, 4)],
      ['mine as captain', () => service.listMyInvites(1, 1)],
      ['wrong actor', () => service.respondInvite(1, 2, 'accept')],
      ['accept', () => service.respondInvite(1, 4, 'accept')],
      ['answered', () => service.respondInvite(1, 4, 'accept')],
      ['second invite', () => service.invitePlayer(1, 3, 'user2')],
      ['reject', () => service.rejectInvite(2, 2)],
      ['reopen', () => service.createInvite({ team_id: 2, user_id: 2, invited_by: 3 })],
      ['cancel', () => service.cancelInvite(2)],
      ['open for accept', () => service.createInvite({ team_id: 2, user_id: 5, invited_by: 3 })],
      ['accept unregistered', () => service.acceptInvite(3, 5)],
      ['other user', () => service.acceptInvite(3, 2)],
      ['list', () => service.listInvites(2)],
      ['missing', () => service.cancelInvite(99)],
      ['closed edition', () => service.listMyInvites(2, 4)],
    ])).toMatchSnapshot();
  });

  it('manages staff', async () => {
    const service = roster();
    expect(await record([
      ['co-host grants host', () => service.createStaffMember({ edition_id: 1, user_id: 8, roles: ['host'], permissions: [], regionCodes: [] }, 5)],
      ['outsider', () => service.createStaffMember({ edition_id: 1, user_id: 8, roles: ['referee'], permissions: [], regionCodes: [] }, 9)],
      ['create', () => service.createStaffMember({ edition_id: 1, user_id: 8, roles: ['referee'], permissions: [], regionCodes: [] }, 5)],
      ['duplicate', () => service.createStaffMember({ edition_id: 1, user_id: 8, roles: ['referee'], permissions: [], regionCodes: [] })],
      ['apply', () => service.applyStaffMember(1, 9, ['referee'])],
      ['apply again', () => service.applyStaffMember(1, 9, ['streamer'])],
      ['apply active', () => service.applyStaffMember(1, 8, ['referee'])],
      ['apply host', () => service.applyStaffMember(1, 10, ['host'])],
      ['apply unknown', () => service.applyStaffMember(1, 10, ['wizard'])],
      ['own row', () => service.setStaffStatus(2, false, 5)],
      ['co-host edits host', () => service.setStaffStatus(1, false, 5)],
      ['disable', () => service.setStaffStatus(4, false, 4)],
      ['already disabled', () => service.setStaffStatus(4, false, 4)],
      ['last host', () => service.setStaffStatus(1, false, 9, { guarded: true })],
      ['update', () => service.updateStaffMember(4, { roles: ['streamer'], scopeType: null, active: true }, 4)],
      ['demote last host', () => service.updateStaffMember(1, { roles: ['referee'] }, 9, { guarded: true })],
      ['by user', () => service.setStaffByUser(1, 7, { active: false }, 4)],
      ['by user new', () => service.setStaffByUser(1, 10, { roles: ['caster'], active: true }, 4)],
      ['by user missing', () => service.setStaffByUser(1, 3, { active: false }, 4)],
      ['delete', () => service.deleteStaffMember(4)],
      ['delete missing', () => service.deleteStaffMember(99)],
    ])).toMatchSnapshot();
  });

  it('answers what staff may do', async () => {
    const service = new StaffPermissionService(createRosterStore(pair()));
    expect(await record([
      ['access', () => service.getAccess(1, 7)],
      ['no access', () => service.getAccess(1, 9)],
      ['accepted', () => service.getAcceptedStaff(1, 4)],
      ['host', () => service.hasCapability(1, 4, 'manageAll' as never)],
      ['in scope', () => service.hasCapability(1, 7, 'referee' as never, { countryCode: 'MX', regionCode: 'MX' })],
      ['nobody', () => service.hasCapability(1, 9, 'referee' as never)],
    ])).toMatchSnapshot();
  });

  it('screens registrations', async () => {
    const service = roster();
    expect(await record([
      ['wrong stage', () => service.screenPlayer({ edition_id: 1, player_id: 1, status: 'approved' } as never)],
      ['other edition', () => service.screenPlayer({ edition_id: 2, player_id: 1, status: 'approved' } as never)],
      ['screen', () => service.screenPlayer({ edition_id: 2, player_id: 10, status: 'pending' } as never)],
      ['screen again', () => service.screenPlayer({ edition_id: 2, player_id: 10, status: 'pending', notes: 'n' } as never)],
      ['reject', () => service.finalizeScreening(1, 'rejected', { reviewer_id: 4, appealable: true, notes: 'no' })],
      ['revert', () => service.revertScreening(1)],
      ['revert pending', () => service.revertScreening(1)],
      ['missing', () => service.revertScreening(99)],
      ['enqueue', () => service.enqueueAutoScreen(2, queue)],
      ['job', () => service.getJobRun(1)],
      ['run', () => service.runAutoScreen(2, { job_run_id: 1 })],
      ['list', () => service.listScreenings(2)],
      ['appeals', () => service.listAppeals(2)],
    ])).toMatchSnapshot();
  });

  it('handles appeals', async () => {
    const service = roster();
    const appeals = new ScreeningAppealService(createRosterStore(pair()), audit, {
      save: async (id, file) => ({ url: `${id}/${file.name}`, name: file.name }) as never,
    }, rosterSources(pair()));
    expect(await record([
      ['screen', () => service.screenPlayer({ edition_id: 2, player_id: 10, status: 'pending' } as never)],
      ['reject', () => service.finalizeScreening(1, 'rejected', { appealable: true })],
      ['mine', () => appeals.getMine(2, 7)],
      ['none', () => appeals.getMine(2, 9)],
      ['reply before appeal', () => appeals.review(1, 4, { message: 'hi' } as never)],
      ['no screening', () => appeals.submitAsPlayer({ edition_id: 2, user_id: 9, message: 'm', files: [] })],
      ['submit', () => appeals.submitAsPlayer({ edition_id: 2, user_id: 7, message: 'please', files: [{ name: 'a.png', buffer: Buffer.from('x') }] })],
      ['reply', () => appeals.review(1, 4, { message: 'looking' } as never)],
      ['accept', () => appeals.review(1, 4, { decision: 'accepted' } as never)],
      ['decided', () => appeals.review(1, 4, { decision: 'denied' } as never)],
      ['after decision', () => appeals.submitAsPlayer({ edition_id: 2, user_id: 7, message: 'm', files: [] })],
      ['missing', () => appeals.review(99, 4, { message: 'x' } as never)],
    ])).toMatchSnapshot();
  });

  it('announces screening results', async () => {
    const service = roster();
    const opts = {
      frontendBaseUrl: 'https://x.test/',
      saveAnnouncement: async (id: number, settings: Record<string, unknown>) => {
        await db.update(editions).set({ settings }).where(eq(editions.id, id));
      },
      postMessage: async () => 'msg-1',
    };
    expect(await record([
      ['template', () => service.getScreeningAnnounceTemplate(2, opts)],
      ['dry run', () => service.announceScreeningResults(2, { dry_run: true, message: 'Hi {{edition.name}}' }, opts)],
      ['no channel', () => service.announceScreeningResults(2, {}, opts)],
      ['manual', () => service.announceScreeningResults(2, { delivery: 'manual', message: 'done' }, opts)],
      ['sent', () => service.announceScreeningResults(2, {}, opts)],
      ['resend', () => service.announceScreeningResults(2, { resend: true, channel_id: '123456789012345678' }, opts)],
      ['no edition', () => service.getScreeningAnnounceTemplate(99, opts)],
    ])).toMatchSnapshot();
  });

  it('moves players and balances free agents', async () => {
    const service = roster();
    expect(await record([
      ['not on team', () => service.repairRoster({ team_id: 1, outgoing_player_id: 2, incoming_player_id: 2 })],
      ['repair', () => service.repairRoster({ team_id: 1, outgoing_player_id: 1, incoming_player_id: 2 })],
      ['transfer', () => service.transferRoster({ player_id: 1, to_team_id: 2 })],
      ['rejected', () => service.transferRoster({ player_id: 99, to_team_id: 2 })],
      ['balance', () => service.balanceFreeAgents(2)],
      ['with existing', () => service.balanceFreeAgents(2, true)],
      ['by tier', () => service.balanceFreeAgents(4)],
      ['no edition', () => service.balanceFreeAgents(99)],
    ])).toMatchSnapshot();
  });

  it('refreshes and derives stats', async () => {
    const service = roster();
    expect(await record([
      ['refresh', () => service.refreshPlayerFromOsu(1)],
      ['missing', () => service.refreshPlayerFromOsu(99)],
      ['enqueue', () => service.enqueueRefreshStats(1, queue)],
      ['run', () => service.runRefreshStats(1, { job_run_id: 1, delayMs: 0 })],
      ['recalculate', () => service.recalculateStats(4)],
      ['import', () => service.importRatings(1, [{ player: 'user1', rating: 5 }, { player: '101', rating: 6 }, { player: 'zz', rating: 1 }])],
      ['no edition', () => service.recalculateStats(99)],
    ])).toMatchSnapshot();
  });

  it('runs a team draft', async () => {
    const service = new TeamDraftService(createRosterStore(pair()), audit, async (id) => { queued.push(['turn', id]); }, rosterSources(pair()));
    const settings = { name: 'Draft', division_id: null, picksPerTeam: 2, pickSeconds: 60 };
    const save = { ...settings, captains: [{ player_id: 5, teamName: 'One' }, { player_id: 6, teamName: '' }] } as never;
    const staff = { user_id: 4, staff: true };
    expect(await record([
      ['wrong mode', () => service.create(1, save)],
      ['taken captain', () => service.create(2, { ...settings, captains: [{ player_id: 4 }, { player_id: 5 }] } as never)],
      ['create', () => service.create(2, save)],
      ['update', () => service.update(2, 1, save)],
      ['list public', () => service.list(2)],
      ['list staff', () => service.list(2, { includeSetup: true })],
      ['hidden', () => service.get(2, 1)],
      ['shuffle', () => service.shuffle(2, 1)],
      ['start', () => service.start(2, 1)],
      ['not your turn', () => service.pick(2, 1, { number: 0, player_id: 7 }, { user_id: 9, staff: false })],
      ['old turn', () => service.pick(2, 1, { number: 3, player_id: 7 }, staff)],
      ['pick', () => service.pick(2, 1, { number: 0, player_id: 7 }, staff)],
      ['gone', () => service.pick(2, 1, { number: 1, player_id: 7 }, staff)],
      ['pause', () => service.pause(2, 1)],
      ['resume', () => service.resume(2, 1)],
      ['undo', () => service.undo(2, 1)],
      ['captain fine', () => service.replaceCaptain(2, 1, { seat: 0, player_id: 8 })],
      ['resume again', () => service.resume(2, 1)],
      ['not expired', () => service.expireTurn(1)],
      ['expire', async () => {
        await db.update(teamDrafts).set({ turnEndsAt: new Date(0) });
        return service.expireOverdue();
      }],
      ['pick rest', () => service.pick(2, 1, { number: 1, player_id: 8 }, staff)],
      ['pick 3', () => service.pick(2, 1, { number: 2, player_id: 9 }, staff)],
      ['pick 4', () => service.pick(2, 1, { number: 3, player_id: 9 }, staff)],
      ['get', () => service.get(2, 1)],
      ['finish', () => service.finish(2, 1)],
      ['remove finished', () => service.remove(2, 1)],
      ['missing', () => service.get(2, 99)],
      ['expire missing', () => service.expireTurn(99)],
      ['second', () => service.create(2, save)],
    ])).toMatchSnapshot();
  });

  it('finds the edition behind an id', async () => {
    const service = roster();
    const resolver = new EditionResolverService(createRosterStore(pair()), editionSources(db));
    expect(await record([
      ['invite', () => service.createInvite({ team_id: 1, user_id: 4, invited_by: 1 })],
      ['screen', () => service.screenPlayer({ edition_id: 2, player_id: 10, status: 'pending' } as never)],
      ['kinds', async () => Promise.all((['player', 'team', 'staffMember', 'screening', 'invite'] as const)
        .flatMap((kind) => [resolver.resolveResource(kind, 1), resolver.resolveResource(kind, 999)]))],
      ['targets', () => Promise.all([
        resolver.resolveScopeTarget('player', 4), resolver.resolveScopeTarget('player', 999),
        resolver.resolveScopeTarget('team', 1), resolver.resolveScopeTarget('tournament', 1),
        resolver.resolveScopeTarget('edition', 1),
      ])],
      ['staff edition', () => resolver.resolveStaffEdition('tournament', 1, 4)],
      ['staff nowhere', () => resolver.resolveStaffEdition('guild', 'g1', 9)],
    ])).toMatchSnapshot();
  });
});
