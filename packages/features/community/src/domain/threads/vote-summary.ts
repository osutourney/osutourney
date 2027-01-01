import type { VoteSummary } from '@osutourney/contracts/community';

function direction(vote: number) {
  if (vote > 0) return 1;
  return vote < 0 ? -1 : 0;
}

export function voteSummary(up: number, down: number, mine: number): VoteSummary {
  const total = up + down;
  return {
    up, down, total,
    approval: total ? Math.round(up / total * 100) : null,
    mine: direction(mine),
  };
}
