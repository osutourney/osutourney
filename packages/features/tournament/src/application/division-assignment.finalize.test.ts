import { describe, expect, it, vi } from 'vitest';
import { PendingAppealsError } from '@osutourney/domain-kit';
import { finalizeAssignment, type DivisionAssignmentRepository } from './division-assignment.js';

function repoWith(overrides: { status?: string; pending?: number; unassigned?: number }) {
  return {
    getEdition: vi.fn().mockResolvedValue({ id: 1, status: overrides.status ?? 'assignment' }),
    listPool: vi.fn().mockResolvedValue(Array.from({ length: overrides.unassigned ?? 0 }, () => ({ accepted: true }))),
    countPendingScreeningAppeals: vi.fn().mockResolvedValue(overrides.pending ?? 0),
    setEditionStatus: vi.fn().mockResolvedValue(undefined),
  };
}

const run = (repo: ReturnType<typeof repoWith>, requireComplete = true) =>
  finalizeAssignment(repo as unknown as DivisionAssignmentRepository, vi.fn(), { edition_id: 1, requireComplete });

describe('finalizeAssignment', () => {
  it('starts the edition when there are no pending appeals and everyone is assigned', async () => {
    const repo = repoWith({});
    await expect(run(repo)).resolves.toEqual({ status: 'active', unassigned: 0 });
    expect(repo.setEditionStatus).toHaveBeenCalledWith(1, 'active');
  });

  it('refuses to start while screening appeals are pending', async () => {
    const repo = repoWith({ pending: 2 });
    await expect(run(repo)).rejects.toBeInstanceOf(PendingAppealsError);
    expect(repo.setEditionStatus).not.toHaveBeenCalled();
  });

  it('keeps requiring a division for every accepted registration', async () => {
    const repo = repoWith({ unassigned: 1 });
    await expect(run(repo)).rejects.toThrow(/still need a division/);
  });

  it('is only available during the assignment stage', async () => {
    const repo = repoWith({ status: 'screening' });
    await expect(run(repo)).rejects.toThrow(/assignment stage/);
  });
});