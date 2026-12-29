import { snakeOrder } from '@osutourney/contracts/roster-draft';
import {
  playerMetric,
  readRosterRules,
  rosterBlock,
  teamComposition,
  type PlayerStats,
  type RosterRules,
} from '@osutourney/contracts/roster-rules';
import { type TeamDraftBlock, type TeamDraftSettings } from '@osutourney/contracts/team-draft';

/** Seat of every pick. */
export function draftSequence({ order, picksPerTeam }: Pick<TeamDraftSettings, 'order' | 'picksPerTeam'>, seats: number): number[] {
  const total = seats * picksPerTeam;
  return order === 'snake'
    ? snakeOrder(Array<number>(seats).fill(picksPerTeam), total)
    : Array.from({ length: total }, (_, number) => number % seats);
}

/** Best player first: lowest rank or BWS, or highest rating. Without a value, last. */
export function bestFirst(rules: Pick<RosterRules, 'metric'> | null) {
  const metric = rules ?? { metric: 'rank' as const };
  const sign = metric.metric === 'rating' ? -1 : 1;
  const value = (player: PlayerStats) => {
    const raw = playerMetric(metric, player);
    return raw == null ? Infinity : raw * sign;
  };
  return (a: PlayerStats & { id: number }, b: PlayerStats & { id: number }): number => {
    const [left, right] = [value(a), value(b)];
    return left === right ? a.id - b.id : left - right;
  };
}

type Edition = { teamSize: number; teamRoster: number; settings?: unknown };

/**
 * Why a team cannot take each player of the pool. Besides the limits of the roster, it keeps
 * the last picks for the tiers the team still has to fill, unless nobody left can fill them.
 */
export function pickBlocks(
  edition: Edition,
  memberTiers: ReadonlyArray<string | null>,
  picksAfter: number,
  pool: ReadonlyArray<{ id: number; tier: string | null }>,
): Map<number, TeamDraftBlock | null> {
  const rules = readRosterRules(edition.settings);
  const missing = (tiers: ReadonlyArray<string | null>) =>
    teamComposition(rules, tiers).reduce((sum, tier) => sum + tier.missing, 0);
  const before = missing(memberTiers);
  const blocks = pool.map(({ id, tier }) => {
    const limit = rosterBlock(edition, memberTiers, tier)?.code ?? null;
    const after = missing([...memberTiers, tier]);
    return { id, limit, needed: after > picksAfter && after >= before };
  });
  const canFill = blocks.some((block) => block.limit === null && !block.needed);
  return new Map(blocks.map(({ id, limit, needed }) => [id, limit ?? (needed && canFill ? 'TIER_NEEDED' : null)]));
}

/** Player a turn gets when its time runs out; `null` skips it. `options` go best first. */
export function timeoutPick<T>(
  timeout: TeamDraftSettings['timeout'],
  options: readonly T[],
  random: () => number = Math.random,
): T | null {
  if (timeout === 'skip' || options.length === 0) return null;
  return options[timeout === 'random' ? Math.floor(random() * options.length) : 0]!;
}

/** Random order for the draw of the captains. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
