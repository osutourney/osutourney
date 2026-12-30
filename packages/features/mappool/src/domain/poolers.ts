import { DomainError } from '@osutourney/domain-kit';
/** Staff role whose members pick maps for the pools (`StaffRole.Mappooler` in the roster feature). */
export const POOLER_ROLE = 'mappooler';

export type PoolerView = {
  id: number;
  name: string;
  avatarUrl: string | null;
  countryCode: string | null;
};

/** A beatmap may only credit an active staff member that holds the mappooler role. */
export class InvalidPoolerError extends DomainError {
  constructor() {
    super('The pooler must be an active mappooler of this edition', 'invalid', 'INVALID_POOLER');
  }
}

export function isActivePooler(staff: { active: boolean; roles: unknown } | undefined): boolean {
  return Boolean(staff?.active && Array.isArray(staff.roles) && staff.roles.includes(POOLER_ROLE));
}

export function attachPooler<T extends { pooler_id: number | null }>(
  map: T,
  byId: ReadonlyMap<number, PoolerView>,
): T & { pooler: PoolerView | null } {
  return { ...map, pooler: map.pooler_id == null ? null : byId.get(map.pooler_id) ?? null };
}

/** The pool's pooler list: everyone credited on at least one map, in pool order, without repeats. */
export function distinctPoolers(
  maps: ReadonlyArray<{ pooler_id: number | null }>,
  byId: ReadonlyMap<number, PoolerView>,
): PoolerView[] {
  const seen = new Set<number>();
  const poolers: PoolerView[] = [];
  for (const map of maps) {
    const pooler = map.pooler_id == null ? undefined : byId.get(map.pooler_id);
    if (!pooler || seen.has(pooler.id)) continue;
    seen.add(pooler.id);
    poolers.push(pooler);
  }
  return poolers;
}
