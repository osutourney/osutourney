import {
  blockingGroupTies,
  drawGroups,
  groupDestination,
  groupSlots,
  rankGroup,
  type GroupMatchResult,
  type GroupStageConfig,
  type GroupStageResult,
  type GroupTable,
} from '@osutourney/contracts/group-stage';

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function intOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

export type GroupNode = { id: number; bracket_id: number; state: unknown };
export type GroupMatchRow = {
  id: number;
  bracket_node_id: number | null;
  home_team_id: number | null;
  away_team_id: number | null;
  winner_team_id: number | null;
  status: string;
  result: unknown;
};
export type GroupScoreRow = { match_id: number; team_id: number | null; won: boolean; details: unknown };

/**
 * Result of a group match from its node and its matches (two in async mode). Maps come
 * from the stored series score or, for live matches, from the maps each team won.
 */
export function readGroupMatch(input: {
  node?: GroupNode;
  matches: readonly GroupMatchRow[];
  scores: readonly GroupScoreRow[];
  /** Maps credited to the winner of a forfeit. */
  forfeitMaps: number;
}): GroupMatchResult | null {
  const state = asObject(input.node?.state);
  const first = input.matches[0];
  const home = intOf(state.home_team_id) ?? first?.home_team_id ?? null;
  const away = intOf(state.away_team_id) ?? first?.away_team_id ?? null;
  if (home == null || away == null) return null;
  const winner = intOf(state.winner_team_id)
    ?? input.matches.find((match) => match.winner_team_id != null)?.winner_team_id
    ?? null;
  const base = { home, away, winner };
  if (winner == null) return base;

  const forfeited = state.forfeit === true
    || input.matches.some((match) => match.status === 'forfeit' || asObject(match.result).forfeit === true);
  if (forfeited) {
    return {
      ...base,
      homeMaps: winner === home ? input.forfeitMaps : 0,
      awayMaps: winner === away ? input.forfeitMaps : 0,
    };
  }
  for (const source of [...input.matches.map((match) => asObject(match.result)), state]) {
    const homeMaps = intOf(source.home_score);
    const awayMaps = intOf(source.away_score);
    if (homeMaps != null && awayMaps != null) return { ...base, homeMaps, awayMaps };
  }
  // Each async lobby only knows its own team, so its maps say nothing until the series ends.
  if (input.matches.length !== 1) return base;
  const wonBy = (teamId: number) => input.scores.filter((score) =>
    score.match_id === first!.id && score.team_id === teamId && score.won
    && asObject(score.details).countsForMatch !== false).length;
  return { ...base, homeMaps: wonBy(home), awayMaps: wonBy(away) };
}

/** Ranked table of one group with the destination of every place. */
export function buildGroupTable(input: {
  bracketId: number | null;
  name: string;
  pool: number;
  teamIds: readonly number[];
  matches: readonly GroupMatchResult[];
  config: GroupStageConfig | null;
  double: boolean;
  tieOrder?: readonly number[] | null;
}): GroupTable {
  const rows = rankGroup({
    teamIds: input.teamIds,
    matches: input.matches,
    tiebreakers: input.config?.tiebreakers,
    manualOrder: input.tieOrder,
  });
  const pool = input.config?.pools[input.pool];
  const pending = input.matches.filter((match) => match.winner == null).length;
  return {
    bracket_id: input.bracketId,
    name: input.name,
    pool: input.pool,
    matches: input.matches.length,
    pending,
    // Ties only matter once nothing left to play can break them.
    ties: pool && pending === 0 ? blockingGroupTies(pool, rows, input.double) : [],
    rows: rows.map((row) => ({
      ...row,
      destination: pool ? groupDestination(pool, row.rank, input.double) : 'out',
    })),
  };
}

const sizes = (config: GroupStageConfig) => config.pools.map((pool) => [pool.groups, pool.size]);

/** Identifies the setup a draw belongs to. */
export const drawShape = (config: GroupStageConfig) => JSON.stringify([config.draw, sizes(config)]);

function sameTeams(a: readonly number[], b: readonly number[]): boolean {
  const members = new Set(a);
  return a.length === b.length && members.size === a.length && b.every((id) => members.has(id));
}

/** The stored draw while it still fits the setup and the teams, else a new one (`null`: staff must do it). */
export function resolveDraw(input: {
  config: GroupStageConfig;
  entrants: readonly number[];
  stored: GroupStageResult | null;
  random?: () => number;
}): number[][] | null {
  const { config, entrants, stored } = input;
  const count = groupSlots(config).length;
  if (
    stored
    && sameTeams(stored.draw.flat(), entrants)
    && (stored.shape === drawShape(config) || (config.draw === 'manual' && stored.draw.length === count))
  ) return stored.draw;
  if (config.draw === 'manual' || entrants.length < count * 2) return null;
  return drawGroups(config, entrants, input.random);
}

/** Why a draw staff made by hand cannot be used, or `null` when it is fine. */
export function invalidDraw(config: GroupStageConfig, entrants: readonly number[], draw: readonly number[][]): string | null {
  if (draw.length !== groupSlots(config).length) return 'The number of groups does not match the division setup';
  if (!sameTeams(draw.flat(), entrants)) return 'Every team must be in exactly one group';
  if (draw.some((teams) => teams.length < 2)) return 'Every group needs at least two teams';
  return null;
}
