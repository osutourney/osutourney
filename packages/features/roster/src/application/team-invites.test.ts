import { createRosterStore } from '../infrastructure/store.js';
import type { DbPair } from '@osutourney/database';
import { editions } from '@osutourney/database/edition';
import { users } from '@osutourney/database/identity';
import { players, teamInvites, teams } from '@osutourney/database/roster';
import { describe, expect, it, vi } from 'vitest';
import { RosterService } from './roster-service.js';
import type { RosterSources } from '../sources.js';

type Row = Record<string, unknown>;
type Tables = { editions?: Row[]; teams?: Row[]; players?: Row[]; invites?: Row[]; users?: Row[]; size?: number; tiers?: string[] };

/**
 * Every query on a table returns the rows given for it, so a test lists only the rows that
 * the case is about. Writes are recorded and echo what they set.
 */
function build(tables: Tables) {
  const writes: { table: string; op: 'insert' | 'update'; values: Row }[] = [];
  const tableNames = new Map<unknown, string>([
    [editions, 'editions'], [teams, 'teams'], [players, 'players'], [teamInvites, 'invites'], [users, 'users'],
  ]);
  const nameOf = (table: unknown) => tableNames.get(table) ?? 'other';
  const query = (rows: Row[]) => {
    const api: Record<string, unknown> = {};
    for (const step of ['where', 'limit', 'orderBy', 'innerJoin', 'leftJoin', 'for']) api[step] = () => api;
    api.then = (resolve: (value: Row[]) => unknown) => Promise.resolve(rows).then(resolve);
    return api;
  };
  const write = (op: 'insert' | 'update', table: unknown) => (values: Row) => {
    const name = nameOf(table);
    writes.push({ table: name, op, values });
    const base = op === 'update' ? (tables[name as keyof Tables] as Row[] | undefined)?.[0] : { id: 900 };
    const result = query([{ ...base, ...values }]);
    result.returning = () => result;
    const done = { returning: () => result, where: () => result };
    return { ...done, onConflictDoNothing: () => done };
  };
  const db: Record<string, unknown> = {
    select: (fields?: Row) => ({
      from: (table: unknown) => {
        if (fields && 'total' in fields) return query([{ total: tables.size ?? 0 }]);
        // Members of the team that the capacity check looks at.
        if (fields && 'tier' in fields && !('id' in fields)) {
          return query(tables.tiers?.map((tier) => ({ tier })) ?? Array(tables.size ?? 0).fill({ tier: null }));
        }
        // The capacity check reads the edition through its team.
        if (fields && 'teamRoster' in fields) return query(tables.editions ?? []);
        return query((tables[nameOf(table) as keyof Tables] as Row[] | undefined) ?? []);
      },
    }),
    insert: (table: unknown) => ({ values: write('insert', table) }),
    update: (table: unknown) => ({ set: write('update', table) }),
  };
  db.execute = async () => [{ locked: true }];
  db.transaction = (run: (tx: unknown) => unknown) => run(db);
  const audit = vi.fn(async () => undefined);
  const sources: RosterSources = {
    edition: async () => tables.editions?.[0] as never,
    tournament: async () => ({ shortName: 'CUP', settings: (tables.teams?.[0]?.settings ?? {}) }),
    users: async () => (tables.users ?? []) as never,
    findUser: async () => tables.users?.[0] as never,
    divisions: async () => [],
    teamHasHistory: async () => false,
  };
  const notifier = vi.fn(async () => undefined);
  const service = new RosterService(createRosterStore({ dbRead: db, dbWrite: db } as unknown as DbPair), audit, sources, null, notifier);
  return { service, writes, audit, notifier };
}

const edition = { id: 1, status: 'registration', teamFormationMode: 'players', teamSize: 2, teamRoster: 3 };
const team = { id: 10, edition_id: 1, captain_id: 100, name: 'Alpha' };
const freeAgent = { id: 50, edition_id: 1, user_id: 200, team_id: null, isReserve: false };
const invite = { id: 7, team_id: 10, user_id: 200, invited_by: 100, status: 'pending', expiresAt: null };
const joinRequest = { ...invite, invited_by: 200 };
const tierSettings = {
  rosterRules: {
    metric: 'rating',
    tiers: [
      { name: 'T1', from: 2000, perTeam: { min: 1, max: 1 } },
      { name: 'T2', to: 1999, perTeam: { min: 2, max: 2 } },
    ],
  },
};
const joined = (writes: { table: string; values: Row }[]) =>
  writes.some((entry) => entry.table === 'players' && entry.values.team_id === 10);

describe('assignToTeam', () => {
  it('stops at the roster cap', async () => {
    const full = build({ editions: [edition], teams: [team], players: [freeAgent], size: 3 });
    await expect(full.service.assignToTeam(50, 10)).rejects.toMatchObject({ code: 'TEAM_FULL', domainKind: 'conflict' });
    expect(full.writes).toEqual([]);

    const room = build({ editions: [edition], teams: [team], players: [freeAgent], size: 2 });
    await room.service.assignToTeam(50, 10);
    expect(joined(room.writes)).toBe(true);
  });

  it('stops at the limit of the tier, which staff can exceed with a reason', async () => {
    const tables = {
      editions: [{ ...edition, settings: tierSettings }], teams: [team], players: [{ ...freeAgent, tier: 'T1' }], tiers: ['T1'],
    };
    await expect(build(tables).service.assignToTeam(50, 10)).rejects.toMatchObject({ code: 'TIER_FULL', domainKind: 'conflict' });
    const forced = build(tables);
    await forced.service.assignToTeam(50, 10, false, { force: true, reason: 'late swap' });
    expect(joined(forced.writes)).toBe(true);
  });

  it('lets staff exceed it with a reason that is audited', async () => {
    const { service, writes, audit } = build({ editions: [edition], teams: [team], players: [freeAgent], size: 3 });
    await expect(service.assignToTeam(50, 10, false, { force: true })).rejects.toMatchObject({ code: 'INVALID' });
    await service.assignToTeam(50, 10, false, { force: true, reason: 'Late substitute' });
    expect(joined(writes)).toBe(true);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ forced: true, reason: 'Late substitute' }),
    }));
  });
});

describe('team invites', () => {
  const world = (row: Row, extra: Tables = {}) =>
    build({ editions: [edition], teams: [team], players: [freeAgent], invites: [row], size: 1, ...extra });

  it('only the invited player accepts an invite, and only the captain cancels it', async () => {
    const { service, writes } = world(invite);
    await expect(service.respondInvite(7, 100, 'accept')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.respondInvite(7, 200, 'cancel')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.respondInvite(7, 999, 'reject')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(writes).toEqual([]);
    expect(await service.respondInvite(7, 200, 'accept')).toMatchObject({ status: 'accepted' });
    expect(joined(writes)).toBe(true);
  });

  it('only the captain accepts a join request', async () => {
    const { service, writes } = world(joinRequest);
    await expect(service.respondInvite(7, 200, 'accept')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(writes).toEqual([]);
    expect(await service.respondInvite(7, 100, 'accept')).toMatchObject({ status: 'accepted' });
    expect(joined(writes)).toBe(true);
  });

  it('keeps the invite pending when the team filled up or the player joined another one', async () => {
    const full = world(invite, { size: 3 });
    await expect(full.service.respondInvite(7, 200, 'accept')).rejects.toMatchObject({ code: 'TEAM_FULL' });
    const taken = world(invite, { players: [{ ...freeAgent, team_id: 11 }] });
    await expect(taken.service.respondInvite(7, 200, 'accept')).rejects.toMatchObject({ code: 'DUPLICATE' });
    expect([...full.writes, ...taken.writes]).toEqual([]);
  });

  it('closes with the registration', async () => {
    const { service } = world(invite, { editions: [{ ...edition, status: 'active' }] });
    await expect(service.respondInvite(7, 200, 'accept')).rejects.toMatchObject({ code: 'REGISTRATIONS_CLOSED' });
  });

  it('lets a registered free agent ask to join', async () => {
    const { service, writes } = build({ editions: [edition], teams: [team], players: [freeAgent], size: 1 });
    await service.requestToJoin(1, 200, 10);
    expect(writes).toEqual([{ table: 'invites', op: 'insert', values: { team_id: 10, user_id: 200, invited_by: 200 } }]);
  });

  it('refuses a join request from outside the edition, from a team member or for a full team', async () => {
    const unregistered = build({ editions: [edition], teams: [team], size: 1 });
    await expect(unregistered.service.requestToJoin(1, 200, 10)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const taken = world(invite, { players: [{ ...freeAgent, team_id: 11 }] });
    await expect(taken.service.requestToJoin(1, 200, 10)).rejects.toMatchObject({ code: 'DUPLICATE' });
    const full = world(invite, { size: 3 });
    await expect(full.service.requestToJoin(1, 200, 10)).rejects.toMatchObject({ code: 'TEAM_FULL' });
    expect([...unregistered.writes, ...taken.writes, ...full.writes]).toEqual([]);
  });

  it('registering for a team asks its captain instead of joining', async () => {
    const { service, writes, notifier } = build({ editions: [edition], teams: [team], size: 1 });
    await service.selfRegisterPlayer(1, 200, { teamId: 10 });
    expect(joined(writes)).toBe(false);
    expect(writes).toContainEqual({
      table: 'invites', op: 'insert', values: { team_id: 10, user_id: 200, invited_by: 200 },
    });
    expect(notifier).not.toHaveBeenCalled();
  });
});

describe('selfCreateTeam', () => {
  it('invites the members without adding or registering them', async () => {
    const { service, writes, notifier } = build({
      editions: [edition],
      teams: [team],
      users: [{ id: 200, discordId: 'd-200' }],
    });
    vi.spyOn(service['teams'], 'assignToTeam').mockResolvedValue(undefined as never);
    await service.selfCreateTeam(1, 100, { name: 'Alpha', memberNames: ['mate'] });
    expect(writes.filter((entry) => entry.table === 'players').map((entry) => entry.values.user_id)).toEqual([100]);
    expect(service['teams'].assignToTeam).toHaveBeenCalledTimes(1);
    expect(writes.filter((entry) => entry.table === 'invites').map((entry) => entry.values))
      .toEqual([{ team_id: 900, user_id: 200, invited_by: 100 }]);
    expect(notifier).toHaveBeenCalledWith(expect.objectContaining({ discord_id: 'd-200', teamName: 'Alpha' }));
  });

  it('writes nothing when a member does not exist', async () => {
    const { service, writes } = build({ editions: [edition], teams: [team] });
    await expect(service.selfCreateTeam(1, 100, { name: 'Alpha', memberNames: ['ghost'] }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(writes).toEqual([]);
  });
});

describe('balanceFreeAgents', () => {
  async function balance(
    pool: number,
    options: { teamSize?: number; teamRoster?: number; settings?: unknown } = {},
    extras: (id: number) => Row = () => ({}),
  ) {
    const agents = Array.from({ length: pool }, (_, index) => ({
      ...freeAgent, id: index + 1, rank: index + 1, ...extras(index + 1),
    }));
    const { service } = build({ editions: [{ ...edition, ...options }], players: agents });
    vi.spyOn(service['teams'], 'listTeamsByEdition').mockResolvedValue([] as never);
    let created = 0;
    vi.spyOn(service['teams'], 'createTeam').mockImplementation(async (input) => ({ ...input, id: 1000 + (created += 1) }) as never);
    const picks: Record<string, number[]> = {};
    vi.spyOn(service['teams'], 'assignToTeam').mockImplementation(async (playerId, teamId, isReserve) => {
      (picks[`${teamId}${isReserve ? 'r' : ''}`] ??= []).push(playerId);
      return undefined as never;
    });
    return { result: await service.balanceFreeAgents(1), picks, service };
  }

  it('snakes, so every team gets the same rank total', async () => {
    const { picks, service } = await balance(8, { teamSize: 2, teamRoster: 2 });
    expect(picks).toEqual({ 1001: [1, 8], 1002: [2, 7], 1003: [3, 6], 1004: [4, 5] });
    expect(vi.mocked(service['teams'].createTeam).mock.calls.map(([input]) => input.name))
      .toEqual(['Auto A01', 'Auto A02', 'Auto A03', 'Auto A04']);
  });

  it('gives every team its share of each tier and leaves the rest free', async () => {
    const { picks, result } = await balance(7, { teamSize: 2, teamRoster: 3, settings: tierSettings }, (id) =>
      (id <= 3 ? { tier: 'T1', rating: 2000 + id } : { tier: 'T2', rating: 1000 + id }));
    expect(picks).toEqual({ 1001: [3, 6, 5], 1002: [2, 7, 4] });
    expect(result).toMatchObject({ teamsCreated: 2, playersAssigned: 6, remaining: 1 });
  });

  it('spreads the leftovers as reserves up to the roster cap', async () => {
    const { picks, result } = await balance(8, { teamSize: 3, teamRoster: 4 });
    expect(picks).toEqual({ 1001: [1, 4, 5], 1002: [2, 3, 6], '1001r': [7], '1002r': [8] });
    expect(result).toMatchObject({ teamsCreated: 2, playersAssigned: 8, remaining: 0 });
  });
});
