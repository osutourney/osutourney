/**
 * How long mappacks live: until their edition is over. A set no pack holds any more is deleted
 * from storage.
 */
import { readMappackState } from '@osutourney/contracts/mappool-rules';
import type { PackStore } from './pack.js';
import type { PackRows } from '../stores.js';
/** Longer than any build: a set just stored is not yet in a pack. */
const UNREFERENCED_FOR_MS = 60 * 60 * 1000;
const FINISHED = ['completed', 'archived'];

export type PackPolicy = 'keep' | 'drop';

export function packPolicy(edition: { status: string }): PackPolicy {
  return FINISHED.includes(edition.status) ? 'drop' : 'keep';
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
    if (policy !== 'drop') {
      // Packs paused by the donations of before are downloadable again.
      if (readMappackState(pool).mappackStatus === 'paused') await packs.setMappackState(pool.id, { mappackStatus: 'ready' });
      continue;
    }
    await packs.dropPackFiles(pool.id);
    await packs.setMappackState(pool.id, { mappackStatus: null, mappackError: null, mappackMaps: null });
    dropped += 1;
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
