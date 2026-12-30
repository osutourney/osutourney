/** Forfeits are the only matches left out of stats; maps that did not count for the match stay in. */
export type StatsMatchLike = { status?: string | null; result?: unknown };

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function isForfeitMatch(match: StatsMatchLike): boolean {
  return match.status === 'forfeit' || asRecord(match.result).forfeit === true;
}

/**
 * A score row feeds the statistics unless its match was forfeited. `details.countsForMatch === false`
 * (an informative map, e.g. a tiebreaker after the series was decided) never excludes it.
 */
export function isStatsRow(row: { match: StatsMatchLike; details?: unknown }): boolean {
  return !isForfeitMatch(row.match);
}

export type DraftEntryLike = { slot?: string | null; beatmap_id?: number | string | null };

export type DraftActionSource = {
  round_id: number | null;
  bans?: readonly DraftEntryLike[];
  protects?: readonly DraftEntryLike[];
  picks?: readonly DraftEntryLike[];
};

export type DraftSlotStats = {
  slot: string;
  picks: number;
  bans: number;
  protects: number;
  /** Percentage (0-100, one decimal) of the drafts in which the slot was picked / banned / protected. */
  pick_rate: number;
  ban_rate: number;
  protect_rate: number;
};

export type DraftStats = {
  drafts: number;
  slots: DraftSlotStats[];
  rounds: Array<{ round_id: number | null; drafts: number; slots: DraftSlotStats[] }>;
};

const rate = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 1000) / 10);

function summarizeSlots(drafts: readonly DraftActionSource[], slotOf: (entry: DraftEntryLike) => string) {
  const counts = new Map<string, { picks: number; bans: number; protects: number }>();
  const bump = (entry: DraftEntryLike, key: 'picks' | 'bans' | 'protects') => {
    const slot = slotOf(entry);
    const current = counts.get(slot) ?? { picks: 0, bans: 0, protects: 0 };
    current[key] += 1;
    counts.set(slot, current);
  };
  for (const draft of drafts) {
    for (const entry of draft.picks ?? []) bump(entry, 'picks');
    for (const entry of draft.bans ?? []) bump(entry, 'bans');
    for (const entry of draft.protects ?? []) bump(entry, 'protects');
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([slot, value]): DraftSlotStats => ({
      slot,
      ...value,
      pick_rate: rate(value.picks, drafts.length),
      ban_rate: rate(value.bans, drafts.length),
      protect_rate: rate(value.protects, drafts.length),
    }));
}

/** Pick / ban / protect counts and rates per mappool slot, overall and per round. */
export function summarizeDraftActions(
  drafts: readonly DraftActionSource[],
  slotByBeatmap: ReadonlyMap<string, string> = new Map(),
): DraftStats {
  const used = drafts.filter((draft) => (draft.picks?.length ?? 0) + (draft.bans?.length ?? 0) + (draft.protects?.length ?? 0) > 0);
  const slotOf = (entry: DraftEntryLike) => {
    if (entry.slot) return entry.slot;
    const id = entry.beatmap_id == null ? '' : String(entry.beatmap_id);
    return slotByBeatmap.get(id) ?? (id ? `#${id}` : '?');
  };
  const byRound = new Map<number | null, DraftActionSource[]>();
  for (const draft of used) byRound.set(draft.round_id, [...(byRound.get(draft.round_id) ?? []), draft]);
  return {
    drafts: used.length,
    slots: summarizeSlots(used, slotOf),
    rounds: [...byRound.entries()]
      .sort(([a], [b]) => (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER))
      .map(([round_id, rows]) => ({ round_id, drafts: rows.length, slots: summarizeSlots(rows, slotOf) })),
  };
}