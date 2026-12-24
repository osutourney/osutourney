import { describe, expect, it, vi } from 'vitest';
import { PendingAppealsError } from '@osutourney/domain-kit';
import { beginCompetition, type DivisionAssignmentRepository } from './division-assignment.js';

function makeRepo(overrides: {
  status?: string;
  pending?: number;
  unassigned?: Array<{ type: 'team' | 'player'; id: number; teamId?: number; accepted?: boolean; screened?: boolean; division_id?: number | null }>;
  divisions?: Array<{ id: number; name: string; status?: string; capacity?: number | null; settings?: Record<string, unknown>; active?: boolean }>;
}) {
  const divisions = overrides.divisions ?? [
    { id: 10, name: 'Main', status: 'pending', capacity: 32, settings: { isDefault: true }, active: true },
  ];
  let pool = (overrides.unassigned ?? []).map((entry) => ({
    type: entry.type,
    id: entry.id,
    name: `Entry ${entry.id}`,
    accepted: entry.accepted ?? true,
    screened: entry.screened ?? true,
    teamId: entry.teamId ?? null,
    division_id: entry.division_id ?? null,
  }));
  const assign = vi.fn(async (params: { entryId: number; plan: { division_id: number | null } }) => {
    pool = pool.map((entry) =>
      entry.id === params.entryId ? { ...entry, division_id: params.plan.division_id } : entry,
    );
  });

  return {
    getEdition: vi.fn().mockResolvedValue({ id: 1, status: overrides.status ?? 'screening' }),
    listDivisions: vi.fn().mockResolvedValue(divisions),
    listPool: vi.fn(async (_editionId: number, _type?: string, unassignedOnly = true) =>
      unassignedOnly ? pool.filter((entry) => entry.division_id == null) : pool,
    ),
    countAssigned: vi.fn().mockResolvedValue(0),
    countPendingScreeningAppeals: vi.fn().mockResolvedValue(overrides.pending ?? 0),
    setEditionStatus: vi.fn().mockResolvedValue(undefined),
    setDivisionStatus: vi.fn().mockResolvedValue(undefined),
    assign,
    allDivisionsCompleted: vi.fn(),
    listBracketData: vi.fn(),
    setWinnerPrefill: vi.fn(),
    confirmWinner: vi.fn(),
  };
}

describe('beginCompetition', () => {
  it('assigns leftovers, goes active, and starts the only division from screening', async () => {
    const repo = makeRepo({
      unassigned: [
        { type: 'team', id: 1 },
        { type: 'team', id: 2 },
      ],
    });
    const audit = vi.fn();
    await expect(
      beginCompetition(repo as unknown as DivisionAssignmentRepository, audit, {
        edition_id: 1,
        startDivisions: true,
      }),
    ).resolves.toMatchObject({
      status: 'active',
      assigned: 2,
      started: [10],
      singleDivision: true,
    });
    expect(repo.setEditionStatus).toHaveBeenCalledWith(1, 'active');
    expect(repo.setDivisionStatus).toHaveBeenCalledWith(10, 'running', expect.any(Date));
    expect(repo.assign).toHaveBeenCalled();
  });

  it('keeps the capacity for teams and leaves their players to the team', async () => {
    const repo = makeRepo({
      divisions: [{ id: 10, name: 'Main', status: 'pending', capacity: 2, settings: { isDefault: true }, active: true }],
      unassigned: [
        { type: 'player', id: 101, teamId: 1 },
        { type: 'player', id: 102 },
        { type: 'player', id: 103, accepted: false },
        { type: 'team', id: 1 },
        { type: 'team', id: 2 },
      ],
    });
    await expect(beginCompetition(repo as unknown as DivisionAssignmentRepository, vi.fn(), { edition_id: 1 }))
      .resolves.toMatchObject({ assigned: 3, forced: 0 });
    expect(repo.assign.mock.calls.map(([params]) => params.entryId)).toEqual([102, 1, 2]);
    expect(repo.countAssigned).toHaveBeenCalledWith(10, 'team');
  });

  it('blocks while appeals are pending', async () => {
    const repo = makeRepo({ pending: 1 });
    await expect(
      beginCompetition(repo as unknown as DivisionAssignmentRepository, vi.fn(), { edition_id: 1 }),
    ).rejects.toBeInstanceOf(PendingAppealsError);
  });

  it('refuses when the edition is already active', async () => {
    const repo = makeRepo({ status: 'active' });
    await expect(
      beginCompetition(repo as unknown as DivisionAssignmentRepository, vi.fn(), { edition_id: 1 }),
    ).rejects.toThrow(/screening or assignment/);
  });
});
