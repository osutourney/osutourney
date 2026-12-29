/**
 * How long mappacks live: until their edition is over, and while the server's donation is active
 * (with a week to renew it). A set no pack holds any more is deleted from storage.
 */
import { readMappackState } from '@osutourney/contracts/mappool-rules';
import { mappackFiles, mappools, mappoolPackFiles } from '@osutourney/database';
import { and, eq, lt, notExists } from 'drizzle-orm';
import type { PackDb, PackStore } from './pack.js';
import { patchMappoolRules } from './infrastructure/writes.js';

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
  db: PackDb,
  store: PackStore,
  policyOf: (editionId: number) => Promise<PackPolicy>,
  now = new Date(),
) {
  const pools = await db.dbRead.selectDistinct({
    id: mappools.id, edition_id: mappools.edition_id, rules: mappools.rules,
  }).from(mappoolPackFiles).innerJoin(mappools, eq(mappools.id, mappoolPackFiles.mappool_id));
  const policies = new Map<number, PackPolicy>();
  let dropped = 0;
  for (const pool of pools) {
    const policy = policies.get(pool.edition_id) ?? await policyOf(pool.edition_id);
    policies.set(pool.edition_id, policy);
    const status = readMappackState(pool.rules).mappackStatus;
    if (policy === 'drop') {
      await db.dbWrite.delete(mappoolPackFiles).where(eq(mappoolPackFiles.mappool_id, pool.id));
      await patchMappoolRules(db.dbWrite, pool.id, { mappackStatus: null, mappackError: null, mappackMaps: null });
      dropped += 1;
    } else if (policy === 'pause' && status !== 'paused') {
      await patchMappoolRules(db.dbWrite, pool.id, { mappackStatus: 'paused' });
    } else if (policy === 'keep' && status === 'paused') {
      await patchMappoolRules(db.dbWrite, pool.id, { mappackStatus: 'ready' });
    }
  }
  return { dropped, deleted: await deleteUnused(db, store, new Date(now.getTime() - UNREFERENCED_FOR_MS)) };
}

async function deleteUnused(db: PackDb, store: PackStore, before: Date) {
  // One statement: a build that claims a file at the same time either keeps it or downloads anew.
  const gone = await db.dbWrite.delete(mappackFiles).where(and(
    lt(mappackFiles.usedAt, before),
    notExists(db.dbWrite.select().from(mappoolPackFiles).where(eq(mappoolPackFiles.file_id, mappackFiles.id))),
  )).returning();
  let deleted = 0;
  for (const file of gone) {
    try {
      await store.delete(file.path);
      deleted += 1;
    } catch {
      // Storage said no: remember the file so the next sweep tries again.
      await db.dbWrite.insert(mappackFiles).values(file).onConflictDoNothing();
    }
  }
  return deleted;
}
