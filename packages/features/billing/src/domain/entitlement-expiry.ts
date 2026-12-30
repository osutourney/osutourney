import { StatusActive, StatusGrace } from './plans.js';

export type ExpirableEntitlement = {
  id: number;
  status: string;
  expiresAt: Date | null;
  graceUntil?: Date | null;
};

export function expiredEntitlementIds<T extends ExpirableEntitlement>(
  rows: T[],
  now = new Date(),
): { enterGrace: number[]; graceExpired: number[] } {
  const enterGrace: number[] = [];
  const graceExpired: number[] = [];
  for (const row of rows) {
    if (row.status === StatusActive && row.expiresAt && row.expiresAt <= now) {
      enterGrace.push(row.id);
      continue;
    }
    if (row.status === StatusGrace && row.graceUntil && row.graceUntil <= now) {
      graceExpired.push(row.id);
    }
  }
  return { enterGrace, graceExpired };
}

export function expiredActiveIds(
  rows: Array<{ id: number; status: string; expiresAt: Date | null }>,
  now = new Date(),
) {
  return expiredEntitlementIds(rows, now).enterGrace;
}
