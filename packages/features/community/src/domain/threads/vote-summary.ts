import type { VoteSummary } from '@osutourney/contracts/community';

export function voteSummary(up: number, down: number, mine: number): VoteSummary {
  const total = up + down;
  return {
    up, down, total,
    approval: total ? Math.round(up / total * 100) : null,
    mine: mine > 0 ? 1 : mine < 0 ? -1 : 0,
  };
}
