/** Mod family from a slot code (`NM1` → `NM`, `DT2` → `DT`, `TB` → `TB`). */
export function modFamily(slot: string): string {
  const trimmed = slot.trim();
  if (!trimmed) return '';
  return trimmed.replace(/[0-9]+$/i, '').toUpperCase() || trimmed.toUpperCase();
}

/**
 * True when appending `nextSlot` would exceed `max` consecutive entries of the same mod family.
 * `max` ≤ 0 or undefined means unlimited.
 */
export function wouldExceedSameModStreak(
  entries: Array<{ slot?: string | null }>,
  nextSlot: string,
  max: number | undefined | null,
): boolean {
  if (max == null || max <= 0) return false;
  const family = modFamily(nextSlot);
  if (!family) return false;
  let streak = 0;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const slot = entries[i]?.slot;
    if (!slot || modFamily(slot) !== family) break;
    streak += 1;
  }
  return streak + 1 > max;
}
