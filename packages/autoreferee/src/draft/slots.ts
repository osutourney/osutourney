import type { DraftRuntime, DraftSide, MappoolSlot } from './types.js';

export type SlotContext = 'protect' | 'ban' | 'player_ban' | 'pick' | 'tb';

export function filterAvailableSlots(
  pool: MappoolSlot[],
  draft: DraftRuntime,
  context: SlotContext,
  /** Side that acts: it cannot close the same map to the rival twice. */
  side?: DraftSide,
): MappoolSlot[] {
  const closed = new Set(draft.playerBans
    .filter((row) => context !== 'player_ban' || row.side === side)
    .map((row) => row.slot));
  const protectedSlots = new Set(draft.protects.map((row) => row.slot));
  const banned = new Set(draft.bans.map((row) => row.slot));
  const picked = new Set(draft.picks.map((row) => row.slot));

  return pool.filter((row) => {
    if (row.tiebreaker) return context === 'tb';
    if (context === 'tb') return false;
    if (picked.has(row.slot) || banned.has(row.slot)) return false;
    if (context === 'protect') {
      if (row.unprotectable || protectedSlots.has(row.slot)) return false;
      return true;
    }
    if (context === 'ban') {
      if (row.unbannable || protectedSlots.has(row.slot) || closed.has(row.slot)) return false;
      return true;
    }
    if (context === 'player_ban') return !closed.has(row.slot);
    // pick: protects still available
    return true;
  });
}

export function formatSlotList(slots: MappoolSlot[]): string {
  if (!slots.length) return '(none)';
  return slots.map((row) => row.slot).join(', ');
}
