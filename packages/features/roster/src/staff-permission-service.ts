import type { StaffAccess } from '@osutourney/contracts/staff-access';
import { staffMembers, type DbPair } from '@osutourney/database';
import { and, eq } from 'drizzle-orm';
import {
  StaffCapability,
  StaffRole,
  capabilitiesFromPermissions,
  isScopedCapability,
  staffCapabilityList,
  staffHasCapability,
} from './staff-capabilities.js';
import { assertStaffScope, type StaffScope, type StaffScopeTarget } from './staff-scope.js';

const STAFF_ROLES = new Set<string>(Object.values(StaffRole));

function staffRoles(raw: unknown): StaffRole[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((role): role is StaffRole =>
    typeof role === 'string' && STAFF_ROLES.has(role));
}

export class StaffPermissionService {
  constructor(private readonly db: DbPair) {}

  /** Everything the web needs to show or hide edition surfaces for one user. */
  async getAccess(edition_id: number, user_id: number): Promise<StaffAccess | null> {
    const staff = await this.getAcceptedStaff(edition_id, user_id);
    if (!staff) return null;
    const roles = staffRoles(staff.roles);
    return {
      roles,
      capabilities: staffCapabilityList(roles, Array.isArray(staff.permissions) ? staff.permissions : []),
      isGuildAdmin: false,
      scope: {
        scopeType: (staff.scopeType as StaffAccess['scope']['scopeType']) ?? null,
        regionCodes: Array.isArray(staff.regionCodes) ? staff.regionCodes : [],
        divisionId: staff.division_id == null ? null : String(staff.division_id),
      },
    };
  }

  async getAcceptedStaff(edition_id: number, user_id: number) {
    const [staff] = await this.db.dbRead.select().from(staffMembers).where(and(
      eq(staffMembers.edition_id, edition_id),
      eq(staffMembers.user_id, user_id),
      eq(staffMembers.active, true),
    )).limit(1);
    return staff ?? null;
  }

  /**
   * Roles and explicit `staff_members.permissions` are additive: a permission
   * grant alone is enough, including for scope-sensitive capabilities.
   */
  async hasCapability(
    edition_id: number,
    user_id: number,
    capability: StaffCapability,
    target?: StaffScopeTarget,
  ): Promise<boolean> {
    const staff = await this.getAcceptedStaff(edition_id, user_id);
    if (!staff) return false;
    const roles = staffRoles(staff.roles);
    const permissions = capabilitiesFromPermissions(
      Array.isArray(staff.permissions) ? staff.permissions : [],
    );
    const allowed = staffHasCapability(roles, capability)
      || permissions.has(StaffCapability.ManageAll)
      || permissions.has(capability);
    if (!allowed) return false;

    const hasManageAll = staffHasCapability(roles, StaffCapability.ManageAll)
      || permissions.has(StaffCapability.ManageAll);
    if (hasManageAll) return true;

    if (isScopedCapability(capability)) {
      const scope: StaffScope = {
        scopeType: staff.scopeType as StaffScope['scopeType'],
        regionCodes: Array.isArray(staff.regionCodes) ? staff.regionCodes : [],
        divisionId: staff.division_id == null ? null : String(staff.division_id),
        hostGuildId: staff.hostGuildId,
      };
      assertStaffScope(scope, target ?? {});
    }
    return true;
  }
}
