/**
 * Which maps make a pool: one per slot, and what was already played is never lost.
 */
import type { SlotTakeoverDto } from '@osutourney/contracts/features';
import { DomainError } from '@osutourney/domain-kit';
import type { BeatmapRow, PoolTx } from '../stores.js';

/** Takes a map out of the pool: deleted, or retired with its history when it was played. */
export async function removeFromPool(tx: PoolTx, map: BeatmapRow, reason: string | undefined): Promise<'deleted' | 'retired'> {
  if (!await tx.wasPlayed(map.id)) {
    await tx.deleteBeatmap(map.id);
    return 'deleted';
  }
  if (!reason) {
    throw DomainError.conflict(
      `${mapName(map)} was already played: give a reason to take it out; its results are kept`,
      'BEATMAP_PLAYED',
    );
  }
  await tx.updateBeatmap(map.id, {
    mappool_id: null, retired_from_mappool_id: map.mappool_id,
    retiredAt: new Date(), retiredReason: reason, updatedAt: new Date(),
  });
  return 'retired';
}

/**
 * Frees a slot for a new map. Returns the place the previous one had, or undefined when the slot
 * was empty.
 */
export async function takeSlot(
  tx: PoolTx, mappoolId: number, slot: string, takeover: SlotTakeoverDto, exceptId?: number,
): Promise<number | undefined> {
  const occupant = await tx.occupant(mappoolId, slot.toUpperCase(), exceptId);
  if (!occupant) return undefined;
  if (!takeover.replace) {
    throw DomainError.conflict(`${slot} already has ${mapName(occupant)}: confirm to replace it`, 'SLOT_TAKEN');
  }
  await removeFromPool(tx, occupant, takeover.reason);
  return occupant.index;
}

/** Last place of the pool plus one. */
export async function nextIndex(tx: PoolTx, mappoolId: number): Promise<number> {
  return await tx.lastIndex(mappoolId) + 1;
}

function mapName(map: { title: string | null; osuBeatmapId: number }): string {
  return map.title ?? `beatmap ${map.osuBeatmapId}`;
}
