export type ScreeningQueueTab = 'pending' | 'reviewed' | 'appeals';

export type ScreeningQueueItem = {
  player: Record<string, unknown>;
  playerId: string;
  screening: Record<string, unknown> | null;
  status: string;
  appeal: string;
  username: unknown;
};

export type ScreeningQueue = {
  pending: ScreeningQueueItem[];
  reviewed: ScreeningQueueItem[];
  appeals: ScreeningQueueItem[];
};

/** Joins each player with its screening (if any); a player without screening is `pending`. */
export function buildScreeningQueueItems(
  players: readonly Record<string, unknown>[],
  screenings: readonly Record<string, unknown>[],
): ScreeningQueueItem[] {
  const screeningByPlayer = new Map(screenings.map((row) => [String(row.player_id), row]));
  return players.map((player) => {
    const screening = screeningByPlayer.get(String(player.id)) ?? null;
    return {
      player,
      playerId: String(player.id),
      screening,
      status: String(screening?.status ?? 'pending'),
      appeal: String(screening?.appealStatus ?? ''),
      username: player.username,
    };
  });
}

/** Splits items into the three review tabs; `matches` narrows each tab (search). */
export function groupScreeningQueue(
  items: readonly ScreeningQueueItem[],
  matches: (item: ScreeningQueueItem) => boolean = () => true,
): ScreeningQueue {
  const visible = items.filter(matches);
  return {
    pending: visible.filter((item) => !item.screening || item.status === 'pending'),
    reviewed: visible.filter((item) => item.status === 'approved' || item.status === 'rejected'),
    appeals: visible.filter((item) => Boolean(item.appeal)),
  };
}

export function screeningQueueTab(value: string | undefined): ScreeningQueueTab {
  return value === 'reviewed' || value === 'appeals' ? value : 'pending';
}
