import type { StaffAccess } from '@osutourney/contracts/staff-access';

/** What one person may see of the maps of a pool: all of them, only their own, or none. */
export type PoolView = 'all' | 'own' | 'none';

/**
 * A published pool is everyone's. Before that, maps are for who builds, tests or referees the pool;
 * a mapper with no other such job sees the maps they made. No access row means the guard let in an
 * integration key or a server admin.
 */
export function poolView(access: StaffAccess | null, published: boolean): PoolView {
  if (published || !access) return 'all';
  const can = new Set<string>(access.capabilities);
  if (['manageAll', 'modifyMappools', 'uploadReplays', 'joinLobbyAsReferee'].some((name) => can.has(name))) return 'all';
  if (can.has('modifyOwnMappedBeatmaps')) return 'own';
  return can.has('viewHiddenMappools') ? 'all' : 'none';
}

/** The maps of `rows` that `view` lets through; collaborations name several mappers. */
export function visibleMaps<T extends Record<string, unknown>>(rows: T[], view: PoolView, osuUsername: string | null): T[] {
  if (view === 'all') return rows;
  const name = osuUsername?.trim().toLowerCase();
  if (view === 'none' || !name) return [];
  return rows.filter((row) =>
    String(row.mapper ?? '').split(/[,&]/).some((mapper) => mapper.trim().toLowerCase() === name));
}
