import { isRoundActive, isRoundStatsPublic } from '@osutourney/contracts/competition';
import { readMatchMeta } from '@osutourney/contracts/match-meta';

/** Rounds the public site can show: staff turn a round off in its settings while it is private. */
export function activeRounds<T>(rounds: readonly T[]): T[] {
  return rounds.filter((round) => isRoundActive((round as { settings?: unknown }).settings));
}

/** Active rounds without the qualifier seeds staff have not published yet. */
export function publicRounds<T>(rounds: readonly T[]): T[] {
  return activeRounds(rounds).map((round) => {
    const { settings } = round as { settings?: unknown };
    if (!settings || typeof settings !== 'object' || !('qualifier' in settings)) return round;
    const { qualifier, ...rest } = settings as Record<string, unknown>;
    return isRoundStatsPublic(rest.statsVisibility) ? round : { ...round, settings: rest };
  });
}

/** Drops the matches, lobbies or nodes of rounds that are turned off; those of no round stay. */
export function inActiveRounds<T>(rows: readonly T[], rounds: readonly unknown[]): T[] {
  const active = new Set(activeRounds(rounds));
  const off = new Set(rounds.filter((round) => !active.has(round)).map((round) => Number((round as { id: unknown }).id)));
  if (!off.size) return [...rows];
  return rows.filter((row) => {
    const { round_id } = row as { round_id?: unknown };
    return round_id == null || !off.has(Number(round_id));
  });
}

/** Matches of the public schedule: in an active round and not flagged hidden by staff. */
export function publicMatches<T>(matches: readonly T[], rounds: readonly unknown[]): T[] {
  return inActiveRounds(matches, rounds)
    .filter((row) => !readMatchMeta((row as { result?: unknown }).result).hidden);
}
