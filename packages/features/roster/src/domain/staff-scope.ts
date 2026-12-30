import { DomainError } from '@osutourney/domain-kit';

export type StaffScopeType = 'country' | 'region' | 'division';

export type StaffScope = {
  scopeType?: StaffScopeType | null;
  regionCodes?: readonly string[] | null;
  divisionId?: string | null;
  hostGuildId?: string | null;
};

export type StaffScopeTarget = {
  countryCode?: string | null;
  regionCode?: string | null;
  divisionId?: string | null;
  hostGuildId?: string | null;
  /** Owner of the tournament; only ever read from the database. */
  hostOwnerId?: number | null;
};

export class StaffScopeError extends DomainError {
  constructor() {
    super('Target is outside the staff member scope', 'forbidden', 'STAFF_SCOPE_FORBIDDEN');
    this.name = 'StaffScopeError';
  }
}

export function assertStaffScope(scope: StaffScope, target: StaffScopeTarget): void {
  if (scope.hostGuildId && scope.hostGuildId !== target.hostGuildId) {
    throw new StaffScopeError();
  }
  if (!scope.scopeType) return;

  if (scope.scopeType === 'division') {
    if (scope.divisionId && scope.divisionId === target.divisionId) return;
    throw new StaffScopeError();
  }

  const allowed = new Set(
    (scope.regionCodes ?? []).map((code) => code.trim().toUpperCase()).filter(Boolean),
  );
  const targetCode = scope.scopeType === 'country'
    ? target.countryCode
    : target.regionCode;
  if (targetCode && allowed.has(targetCode.trim().toUpperCase())) return;
  throw new StaffScopeError();
}
