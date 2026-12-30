import { createRosterStore } from '../infrastructure/store.js';
import { StaffRole } from '../domain/staff-capabilities.js';
import { describe, expect, it, vi } from 'vitest';
import { RosterService } from './roster-service.js';

type Row = { id: number; edition_id: number; user_id: number; roles: string[]; permissions: string[]; active: boolean };
const row = (user_id: number, roles: string[], permissions: string[] = []): Row =>
  ({ id: user_id, edition_id: 1, user_id, roles, permissions, active: true });

/** Answers each `select` in order; writes return what they were given. */
function service(selects: Row[][]) {
  const chain = { from: () => chain, where: () => chain, limit: async () => selects.shift() ?? [] };
  const writes = vi.fn();
  const write = (values: object) => {
    writes(values);
    const done = { returning: async () => [{ id: 99, ...values }] };
    return { ...done, where: () => done };
  };
  const db = {
    dbRead: { select: () => chain },
    dbWrite: { insert: () => ({ values: write }), update: () => ({ set: write }) },
  };
  return { roster: new RosterService(createRosterStore(db as never), vi.fn(), { edition: async () => undefined, users: async () => [] } as never), writes };
}

const COHOST = row(2, [StaffRole.CoHost]);
const REFEREE = row(3, ['referee']);
const create = (extra: object) => ({ edition_id: 1, user_id: 9, roles: [], permissions: [], regionCodes: [], ...extra });

describe('staff privileges', () => {
  it('does not let a co-host add a host or full control by permission', async () => {
    for (const extra of [{ roles: [StaffRole.Host] }, { permissions: ['manageAll'] }]) {
      const { roster, writes } = service([[COHOST]]);
      await expect(roster.createStaffMember(create(extra), 2, { guarded: true })).rejects.toThrow('Only host');
      expect(writes).not.toHaveBeenCalled();
    }
  });

  it('lets a co-host add a referee', async () => {
    const { roster, writes } = service([[COHOST], []]);
    await roster.createStaffMember(create({ roles: ['referee'] }), 2, { guarded: true });
    expect(writes).toHaveBeenCalledOnce();
  });

  it('does not let a co-host grant manageAll to existing staff', async () => {
    const { roster } = service([[REFEREE], [COHOST]]);
    await expect(roster.updateStaffMember(3, { permissions: ['manageAll'] }, 2, { guarded: true }))
      .rejects.toThrow('Only host');
  });

  it('treats a server admin without a staff row as host, only behind the guard', async () => {
    const allowed = service([[REFEREE], []]);
    await allowed.roster.updateStaffMember(3, { roles: [StaffRole.CoHost] }, 7, { guarded: true });
    expect(allowed.writes).toHaveBeenCalledOnce();
    const refused = service([[REFEREE], []]);
    await expect(refused.roster.updateStaffMember(3, { roles: ['caster'] }, 7)).rejects.toThrow('Not staff');
  });
});
