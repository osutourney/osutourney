import { STAFF_CAPABILITY_VALUES } from '@osutourney/contracts/staff-access';
import { describe, expect, it } from 'vitest';
import {
  StaffCapability,
  StaffRole,
  capabilitiesForRoles,
  capabilitiesFromPermissions,
  guildAdminAccess,
  staffCapabilityList,
  staffHasCapability,
} from './staff-capabilities.js';
import { StaffScopeError, assertStaffScope } from './staff-scope.js';

describe('staff capabilities', () => {
  it('gives hosts every capability through ManageAll', () => {
    const capabilities = capabilitiesForRoles([StaffRole.Host]);
    expect(capabilities.has(StaffCapability.ManageAll)).toBe(true);
    expect(capabilities.has(StaffCapability.ModifyScores)).toBe(true);
    expect(capabilities.has(StaffCapability.ManageScopedRoster)).toBe(true);
  });

  it('ignores legacy tryout role and permission values', () => {
    const legacyRole = 'tryout_host' as unknown as StaffRole;
    const permissions = capabilitiesFromPermissions(['manageTryouts']);

    expect(staffHasCapability([legacyRole], StaffCapability.ManageScreenings)).toBe(false);
    expect(permissions.has(StaffCapability.ManageScreenings)).toBe(false);
    expect([...permissions]).toEqual([]);
  });
});

describe('staff scopes', () => {
  it('allows a scoped target inside scope', () => {
    expect(() => assertStaffScope(
      { scopeType: 'country', regionCodes: ['ca'] },
      { countryCode: 'CA' },
    )).not.toThrow();
  });

  it('rejects a scoped target outside scope', () => {
    expect(() => assertStaffScope(
      { scopeType: 'division', divisionId: 'division-a' },
      { divisionId: 'division-b' },
    )).toThrow(StaffScopeError);
  });
});

describe('staff access', () => {
  it('keeps the contract capability list equal to the enforced enum', () => {
    expect([...STAFF_CAPABILITY_VALUES].sort()).toEqual(Object.values(StaffCapability).sort());
  });

  it('merges role capabilities with explicit grants', () => {
    const list = staffCapabilityList([StaffRole.Streamer], [StaffCapability.ModifyMappools]);
    expect(list).toContain(StaffCapability.JoinLobbyAsStreamer);
    expect(list).toContain(StaffCapability.ModifyMappools);
    expect(list).not.toContain(StaffCapability.ManageAll);
  });

  it('gives a guild admin full access but keeps an existing staff scope', () => {
    const scope = { scopeType: 'division' as const, regionCodes: [], divisionId: '4' };
    const access = guildAdminAccess({ roles: ['referee'], capabilities: [], isGuildAdmin: false, scope });
    expect(access.capabilities).toContain(StaffCapability.ManageAll);
    expect(access.isGuildAdmin).toBe(true);
    expect(access.scope).toEqual(scope);
  });
});
