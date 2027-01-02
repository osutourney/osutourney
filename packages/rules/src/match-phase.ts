/** Where a match stands for the people looking at it, whatever the stored status says. */
export const MATCH_PHASES = ['live', 'soon', 'overdue', 'upcoming', 'pending', 'finished', 'cancelled'] as const;
export type MatchPhase = (typeof MATCH_PHASES)[number];

/** Accent of each phase; a cancelled match has none. */
export const MATCH_PHASE_ACCENT: Record<MatchPhase, 'rose' | 'amber' | 'sky' | 'violet' | 'teal' | undefined> = {
  live: 'rose', soon: 'amber', overdue: 'amber', upcoming: 'sky', pending: 'violet', finished: 'teal', cancelled: undefined,
};

export const LIVE_MATCH_STATUSES = ['in_progress', 'ongoing', 'live', 'playing', 'started', 'running'];
const LIVE = new Set(LIVE_MATCH_STATUSES);
const FINISHED = new Set(['completed', 'finished', 'closed', 'forfeit', 'done']);
const SOON_MS = 24 * 60 * 60 * 1000;

export function matchPhase(match: {
  status?: string | null;
  scheduledAt?: string | Date | null;
  /** Both sides are known. */
  hasTeams: boolean;
  now?: Date;
}): MatchPhase {
  const status = (match.status ?? '').toLowerCase();
  if (status === 'cancelled' || status === 'canceled') return 'cancelled';
  if (FINISHED.has(status)) return 'finished';
  if (LIVE.has(status)) return 'live';
  if (status === 'lobby_open') return 'soon';
  const at = match.scheduledAt ? new Date(match.scheduledAt).getTime() : Number.NaN;
  if (status === 'postponed' || Number.isNaN(at) || !match.hasTeams) return 'pending';
  const left = at - (match.now ?? new Date()).getTime();
  if (left < 0) return 'overdue';
  return left <= SOON_MS ? 'soon' : 'upcoming';
}
