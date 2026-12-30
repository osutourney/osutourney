import type { DbPair } from '@osutourney/database';
import { describe, expect, it, vi } from 'vitest';
import { createProductStore, ProductService } from '../../index.js';
import { stubSources } from '../../domain/sources.fixture.js';
import { nextMatchOf } from './match-proposal.js';
import { selectQueue } from '../select-queue.fixture.js';

const moveTeam = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('./qualifier-lobby-membership.js', async (original) => ({
  ...await original<typeof import('./qualifier-lobby-membership.js')>(),
  moveTeamToQualifierLobby: moveTeam,
}));

describe('schedule approval', () => {
  it('creates and seats the team in a proposed qualifier lobby', async () => {
    const request = {
      id: 1,
      edition_id: 2,
      team_id: 3,
      status: 'pending',
      type: 'qualifier_propose_lobby',
      payload: { round_id: 4, schedule_at: '2026-11-14T20:00:00.000Z' },
    };
    const dbRead = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn(async () => [request]) })),
        })),
      })),
    };
    const inserts: Array<Record<string, unknown>> = [];
    const dbWrite = {
      transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run({
        select: selectQueue([[request]]).select,
        insert: vi.fn(() => ({
          values: vi.fn((values: Record<string, unknown>) => {
            inserts.push(values);
            return { returning: vi.fn(async () => [{ id: 5, ...values }]) };
          }),
        })),
        update: vi.fn(() => ({
          set: vi.fn((values: Record<string, unknown>) => ({
            where: vi.fn(() => ({ returning: vi.fn(async () => [{ ...request, ...values }]) })),
          })),
        })),
      })),
    };
    const service = new ProductService(
      createProductStore({ dbRead, dbWrite } as unknown as DbPair),
      vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
    await service.approveScheduleRequest(1, {});
    expect(inserts[0]).toMatchObject({
      edition_id: 2,
      round_id: 4,
      settings: { team_ids: [3] },
    });
  });

  it('moves a team between qualifier lobbies', async () => {
    const request = {
      id: 1,
      edition_id: 2,
      team_id: 3,
      status: 'pending',
      type: 'qualifier_switch_lobby',
      payload: { from_lobby_id: 10, lobby_id: 20 },
    };
    const dbRead = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn(async () => [request]) })),
        })),
      })),
    };
    const tx = {
      select: selectQueue([[request]]).select,
      update: vi.fn(() => ({
        set: vi.fn((values: Record<string, unknown>) => ({
          where: vi.fn(() => ({ returning: vi.fn(async () => [{ ...request, ...values }]) })),
        })),
      })),
    };
    const dbWrite = { transaction: vi.fn(async (run: (value: unknown) => Promise<unknown>) => run(tx)) };
    const service = new ProductService(
      createProductStore({ dbRead, dbWrite } as unknown as DbPair),
      vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
    await service.approveScheduleRequest(1, {});
    // The lobby it leaves is where the team is now, not the one the request remembered.
    expect(moveTeam).toHaveBeenCalledWith(expect.objectContaining({ handle: tx }), expect.anything(), { edition_id: request.edition_id, lobby_id: 20, team_id: request.team_id });
  });
});

describe('two approvals at the same time', () => {
  it('applies the request once', async () => {
    const request = { id: 1, edition_id: 2, team_id: 3, status: 'pending', type: 'qualifier_propose_lobby', payload: { round_id: 4 } };
    const insert = vi.fn();
    const service = new ProductService(createProductStore({
      dbRead: selectQueue([[request]]),
      dbWrite: {
        transaction: (run: (tx: unknown) => Promise<unknown>) =>
          run({ select: selectQueue([[{ status: 'approved' }]]).select, insert }),
      },
    } as unknown as DbPair), vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
    await expect(service.approveScheduleRequest(1, {})).rejects.toThrow('just resolved');
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('match-time proposals', () => {
  const node = { id: 7, state: { home_team_id: 3, away_team_id: 4 } };
  const proposal = {
    id: 1, edition_id: 2, team_id: 3, requested_by: 10, status: 'pending', type: 'bracket_propose_time',
    resolution: {}, payload: { bracket_node_id: 7, schedule_at: '2026-11-14T20:00:00.000Z' },
  };

  function serviceWith(selects: unknown[][]) {
    const written: Array<Record<string, unknown>> = [];
    const write = (values: Record<string, unknown>) => {
      written.push(values);
      return { returning: async () => [values], where: () => ({ returning: async () => [values] }) };
    };
    const reader = selectQueue(selects);
    const dbWrite = {
      insert: () => ({ values: write }),
      update: () => ({ set: write }),
      transaction: async (run: (tx: unknown) => Promise<unknown>) => run({ select: reader.select, update: () => ({ set: write }) }),
    };
    const service = new ProductService(createProductStore({ dbRead: { select: reader.select }, dbWrite } as unknown as DbPair), vi.fn(async () => undefined), undefined, 'https://app.test', stubSources());
    return { service, written };
  }

  it.each([
    ['someone who captains no team', []],
    ['the captain of another match', [{ id: 99 }]],
    ['the captain of the team that asked', [{ id: 3 }]],
  ])('rejects %s', async (_name, captained) => {
    const { service } = serviceWith([[proposal], captained, [node]]);
    await expect(service.peerAcceptScheduleRequest(1, 20)).rejects.toMatchObject({ domainKind: 'forbidden' });
  });

  it('accepts the captain of the other team', async () => {
    const { service, written } = serviceWith([[proposal], [{ id: 4 }], [node]]);
    await service.peerAcceptScheduleRequest(1, 20);
    expect(written[0]).toMatchObject({ status: 'peer_accepted' });
  });

  it('still rejects the requester accepting their own proposal', async () => {
    const { service } = serviceWith([[proposal]]);
    await expect(service.peerAcceptScheduleRequest(1, 10)).rejects.toMatchObject({ domainKind: 'invalid' });
  });

  it('is about the next match of the team when none is named', async () => {
    const team = { id: 3, edition_id: 2 };
    const { service, written } = serviceWith([[team], [node]]);
    await service.createScheduleRequest({
      edition_id: 2, team_id: 3, requested_by: 10, kind: 'bracket_propose_time',
      payload: { schedule_at: '2026-11-14T20:00:00.000Z' },
    });
    expect(written[0]).toMatchObject({ team_id: 3, payload: { bracket_node_id: 7 } });
  });

  it('skips decided matches and the ones still waiting for a rival', () => {
    const nodes = [
      { id: 1, teamIds: [3, 4], decided: true },
      { id: 2, teamIds: [3], decided: false },
      { id: 3, teamIds: [5, 6], decided: false },
      { id: 4, teamIds: [6, 3], decided: false },
    ];
    expect(nextMatchOf(nodes, 3)?.id).toBe(4);
    expect(nextMatchOf(nodes, 9)).toBeUndefined();
  });

  it('approving moves the lobbies of the match that were not played', async () => {
    const accepted = { ...proposal, status: 'peer_accepted' };
    const lobbies = [{ id: 20, status: 'scheduled' }, { id: 21, status: 'closed' }];
    const { service, written } = serviceWith([[accepted], [accepted], [node], lobbies]);
    await service.approveScheduleRequest(1, {});
    expect(written[0]).toMatchObject({ scheduledAt: new Date('2026-11-14T20:00:00.000Z') });
    expect(written.at(-1)).toMatchObject({ status: 'approved' });
  });
});
