import type { StaffAccess, StaffCapabilityName } from '@osutourney/contracts/staff-access';

/**
 * True when the user holds at least one of the capabilities. `manageAll` is
 * expanded by the API, but is checked here too so hosts never lose a surface.
 * This only shapes the UI; the API guards stay the authority.
 */
export function canAny(
  access: StaffAccess | null | undefined,
  anyOf: readonly StaffCapabilityName[],
): boolean {
  if (!access) return false
  if (access.capabilities.includes("manageAll")) return true
  return anyOf.some((capability) => access.capabilities.includes(capability))
}

/** Scoped capabilities (roster, screenings) only apply inside the staff scope. */
export function isScopedStaff(access: StaffAccess | null | undefined): boolean {
  if (!access) return false
  if (access.capabilities.includes("manageAll")) return false
  return access.scope.scopeType !== null
}
