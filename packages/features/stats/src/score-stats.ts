export type TeamMapScore = { team_id: number; slot: string; score: number };

export type PlayerMapScore = {
  player_id: number;
  team_id: number | null;
  slot: string;
  score: number;
  accuracy: number | null;
};

export type SlotScore = { best: number; average: number; plays: number };

export type TeamSlotScores = {
  team_id: number;
  /** Per slot (NM1, HD2, ...): best and average team score across matches. */
  slots: Record<string, SlotScore>;
};

export type PlayerScoreSummary = {
  player_id: number;
  team_id: number | null;
  plays: number;
  best: number;
  average: number;
  /** Mean accuracy over plays that reported one (as stored), or null. */
  accuracy: number | null;
};

export type SlotLeaderboard = {
  slot: string;
  entries: Array<{ player_id: number; team_id: number | null; score: number }>;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** NM2 before NM10, and mod groups in alphabetical order. */
export function compareSlots(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true });
}

export function sortedSlots(slots: Iterable<string>): string[] {
  return [...new Set(slots)].sort(compareSlots);
}

/** Best and average team score per team and slot. */
export function summarizeTeamSlots(rows: readonly TeamMapScore[]): TeamSlotScores[] {
  const byTeam = new Map<number, Map<string, number[]>>();
  for (const row of rows) {
    const slots = byTeam.get(row.team_id) ?? new Map<string, number[]>();
    slots.set(row.slot, [...(slots.get(row.slot) ?? []), row.score]);
    byTeam.set(row.team_id, slots);
  }
  return [...byTeam.entries()]
    .sort(([a], [b]) => a - b)
    .map(([team_id, slots]) => ({
      team_id,
      slots: Object.fromEntries(
        [...slots.entries()].map(([slot, scores]) => [slot, {
          best: Math.max(...scores),
          average: round2(scores.reduce((sum, s) => sum + s, 0) / scores.length),
          plays: scores.length,
        }]),
      ),
    }));
}

/** Plays, best and average score, and mean accuracy per player. */
export function summarizePlayers(rows: readonly PlayerMapScore[]): PlayerScoreSummary[] {
  const byPlayer = new Map<number, PlayerMapScore[]>();
  for (const row of rows) byPlayer.set(row.player_id, [...(byPlayer.get(row.player_id) ?? []), row]);

  return [...byPlayer.entries()].map(([player_id, plays]) => {
    const accuracies = plays.flatMap((play) => (play.accuracy === null ? [] : [play.accuracy]));
    return {
      player_id,
      team_id: plays.find((play) => play.team_id !== null)?.team_id ?? null,
      plays: plays.length,
      best: Math.max(...plays.map((play) => play.score)),
      average: round2(plays.reduce((sum, play) => sum + play.score, 0) / plays.length),
      accuracy: accuracies.length === 0
        ? null
        : round2(accuracies.reduce((sum, value) => sum + value, 0) / accuracies.length),
    };
  }).sort((a, b) => b.average - a.average || a.player_id - b.player_id);
}

/** Top individual scores for each slot. */
export function slotLeaderboards(rows: readonly PlayerMapScore[], limit = 5): SlotLeaderboard[] {
  return sortedSlots(rows.map((row) => row.slot)).map((slot) => ({
    slot,
    entries: rows
      .filter((row) => row.slot === slot)
      .sort((a, b) => b.score - a.score || a.player_id - b.player_id)
      .slice(0, limit)
      .map(({ player_id, team_id, score }) => ({ player_id, team_id, score })),
  }));
}
