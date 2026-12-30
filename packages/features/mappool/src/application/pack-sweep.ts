/**
 * How long mappacks live: until their edition is over, and while the server's donation is active
 * (with a week to renew it). A set no pack holds any more is deleted from storage.
 */
import { readMappackState } from '@osutourney/contracts/mappool-rules';
import type { PackStore } from './pack.js';
import type { PackRows } from '../stores.js';

export const PACK_RENEWAL_DAYS = 7;
/** Longer than any build: a set just stored is not yet in a pack. */
const UNREFERENCED_FOR_MS = 60 * 60 * 1000;
const FINISHED = ['completed', 'archived'];

export type PackPolicy = 'keep' | 'pause' | 'drop';

export function packPolicy(
  edition: { status: string; donorLapsedAt: Date | null },
  now = new Date(),
): PackPolicy {
  if (FINISHED.includes(edition.status)) return 'drop';
  if (!edition.donorLapsedAt) return 'keep';
  const days = (now.getTime() - edition.donorLapsedAt.getTime()) / 86_400_000;
  return days >= PACK_RENEWAL_DAYS ? 'drop' : 'pause';
}

export async function sweepMappacks(
  { packs }: { packs: PackRows },
  store: PackStore,
  policyOf: (editionId: number) => Promise<PackPolicy>,
  now = new Date(),
) {
  const pools = await packs.packedPools();
  const policies = new Map<number, PackPolicy>();
  let dropped = 0;
  for (const pool of pools) {
    const policy = policies.get(pool.edition_id) ?? await policyOf(pool.edition_id);
    policies.set(pool.edition_id, policy);
    const status = readMappackState(pool).mappackStatus;
    if (policy === 'drop') {
      await packs.dropPackFiles(pool.id);
      await packs.setMappackState(pool.id, { mappackStatus: null, mappackError: null, mappackMaps: null });
      dropped += 1;
    } else if (policy === 'pause' && status !== 'paused') {
      await packs.setMappackState(pool.id, { mappackStatus: 'paused' });
    } else if (policy === 'keep' && status === 'paused') {
      await packs.setMappackState(pool.id, { mappackStatus: 'ready' });
    }
  }
  return { dropped, deleted: await deleteUnused(packs, store, new Date(now.getTime() - UNREFERENCED_FOR_MS)) };
}

async function deleteUnused(packs: PackRows, store: PackStore, before: Date) {
  const gone = await packs.deleteUnused(before);
  let deleted = 0;
  for (const file of gone) {
    try {
      await store.delete(file.path);
      deleted += 1;
    } catch {
      // Storage said no: remember the file so the next sweep tries again.
      await packs.restoreFile(file);
    }
  }
  return deleted;
}
