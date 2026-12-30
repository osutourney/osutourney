import { createRosterStore } from '../infrastructure/store.js';
import type { DbPair } from '@osutourney/database';
import { describe, expect, it } from 'vitest';
import { StaffCapability, StaffRole, lobbyRoleCapability } from '../domain/staff-capabilities.js';
import { StaffScopeError } from '../domain/staff-scope.js';
import { StaffPermissionService } from './staff-permission-service.js';

type StaffRow = {
  roles: unknown;
  permissions: unknown;
  scopeType: unknown;
  regionCodes: unknown;
  division_id: number | null;
  hostGuildId: string | null;
};

function serviceFor(staff: StaffRow | null): StaffPermissionService {
  const db = {
    dbRead: {
      select: () => ({
        from: () => ({
          where: () => ({ limit: async () => (staff ? [staff] : []) }),
        }),
      }),
    },
    dbWrite: {},
  } as unknown as DbPair;
  return new StaffPermissionService(createRosterStore(db));
}

const row = (overrides: Partial<StaffRow> = {}): StaffRow => ({
  roles: [],
  permissions: [],
  scopeType: null,
  regionCodes: [],
  division_id: null,
  hostGuildId: null,
  ...overrides,
});

describe('StaffPermissionService', () => {
  it('honors explicit staff permissions in addition to roles', async () => {
    const service = serviceFor(row({ permissions: [StaffCapability.ModifyMappools] }));
    await expect(service.hasCapability(7, 9, StaffCapability.ModifyMappools)).resolves.toBe(true);
  });

  it('lets ManageAll from permissions bypass scope checks', async () => {
    const service = serviceFor(row({
      permissions: [StaffCapability.ManageAll],
      scopeType: 'country',
      regionCodes: ['US'],
    }));
    await expect(service.hasCapability(7, 9, StaffCapability.ManageScopedRoster, { countryCode: 'DE' }))
      .resolves.toBe(true);
  });

  it('enforces scope for a permission-only scoped capability', async () => {
    const service = serviceFor(row({
      permissions: [StaffCapability.ManageScopedRoster],
      scopeType: 'country',
      regionCodes: ['US'],
    }));
    await expect(service.hasCapability(7, 9, StaffCapability.ManageScopedRoster, { countryCode: 'US' }))
      .resolves.toBe(true);
    await expect(service.hasCapability(7, 9, StaffCapability.ManageScopedRoster, { countryCode: 'DE' }))
      .rejects.toBeInstanceOf(StaffScopeError);
  });

  it('does not grant unrelated capabilities from roles', async () => {
    const service = serviceFor(row({ roles: [StaffRole.Streamer] }));
    await expect(service.hasCapability(7, 9, StaffCapability.ModifyMappools)).resolves.toBe(false);
    await expect(service.hasCapability(7, 9, StaffCapability.JoinLobbyAsStreamer)).resolves.toBe(true);
  });

  it('denies when no accepted staff row exists', async () => {
    const service = serviceFor(null);
    await expect(service.hasCapability(7, 9, StaffCapability.ReadDashboard)).resolves.toBe(false);
  });

  it('reports role capabilities and scope for the web', async () => {
    const service = serviceFor(row({
      roles: [StaffRole.RegionalHost],
      scopeType: 'country',
      regionCodes: ['US'],
    }));
    const access = await service.getAccess(7, 9);
    expect(access?.capabilities).toContain(StaffCapability.ManageScopedRoster);
    expect(access?.capabilities).not.toContain(StaffCapability.ManageAll);
    expect(access?.scope).toEqual({ scopeType: 'country', regionCodes: ['US'], divisionId: null });
    expect(access?.isGuildAdmin).toBe(false);
  });

  it('returns no access for people who are not accepted staff', async () => {
    await expect(serviceFor(null).getAccess(7, 9)).resolves.toBeNull();
  });
});

describe('staff permission helpers', () => {
  it('maps lobby roles to the correct join capabilities', () => {
    expect(lobbyRoleCapability('referee')).toBe(StaffCapability.JoinLobbyAsReferee);
    expect(lobbyRoleCapability('streamer')).toBe(StaffCapability.JoinLobbyAsStreamer);
    expect(lobbyRoleCapability('caster')).toBe(StaffCapability.JoinLobbyAsCaster);
    expect(lobbyRoleCapability('admin')).toBeUndefined();
  });
});
