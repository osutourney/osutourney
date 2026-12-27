import {
  bracketNodes,
  divisions,
  lobbies,
  matches,
  phases,
  rounds,
  type Database,
} from '@osutourney/database';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { roundEditionIdSql, roundEditionScope } from './edition-scope.js';
import { DomainError } from '@osutourney/domain-kit';

export type MatchCorrections = {
  match_id: number;
  locked: boolean;
  editable: boolean;
  reason: '' | 'next_round_started';
  next_round_id: number | null;
  next_bracket_node_id: number | null;
};

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function matchFinished(match: {
  status: string;
  winner_team_id: number | null;
}): boolean {
  return match.status === 'completed'
    || match.status === 'cancelled'
    || Boolean(match.winner_team_id);
}

async function roundStarted(db: Database, roundId: number): Promise<boolean> {
  const [round] = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!round) return false;
  const status = String(asObject(round.settings).status ?? '');
  if (status === 'ongoing' || status === 'finished') return true;

  const matchRows = await db.select({ status: matches.status }).from(matches)
    .where(and(
      eq(matches.round_id, roundId),
      inArray(matches.status, ['lobby_open', 'ongoing', 'completed', 'in_progress']),
    ))
    .limit(1);
  if (matchRows.length > 0) return true;

  const lobbyRows = await db.select({ status: lobbies.status }).from(lobbies)
    .where(and(
      eq(lobbies.round_id, roundId),
      inArray(lobbies.status, ['locked', 'scores_locked', 'closed', 'ongoing']),
    ))
    .limit(1);
  return lobbyRows.length > 0;
}

/** Next enabled round of the same division. */
async function nextRoundAfter(db: Database, match: typeof matches.$inferSelect): Promise<number | null> {
  if (!match.round_id) return null;
  const [current] = await db.select({
    round: rounds,
    edition_id: roundEditionIdSql,
  }).from(rounds)
    .leftJoin(phases, eq(phases.id, rounds.phase_id))
    .leftJoin(divisions, eq(divisions.id, rounds.division_id))
    .where(eq(rounds.id, match.round_id))
    .limit(1);
  if (!current || current.edition_id == null) return null;

  const siblings = await db.select({ round: rounds })
    .from(rounds)
    .leftJoin(phases, eq(phases.id, rounds.phase_id))
    .leftJoin(divisions, eq(divisions.id, rounds.division_id))
    .where(roundEditionScope(current.edition_id))
    .orderBy(asc(rounds.index));

  const enabled = siblings
    .map((row) => row.round)
    .filter((round) => round.division_id === current.round.division_id)
    .filter((round) => asObject(round.settings).enabled !== false);
  const idx = enabled.findIndex((round) => round.id === current.round.id);
  if (idx < 0 || idx + 1 >= enabled.length) return null;
  return enabled[idx + 1]!.id;
}

async function nodeStarted(db: Database, nodeId: number): Promise<boolean> {
  const [node] = await db.select().from(bracketNodes).where(eq(bracketNodes.id, nodeId)).limit(1);
  if (!node) return false;
  const status = String(asObject(node.state).status ?? '');
  if (['ongoing', 'in_progress', 'completed', 'finished'].includes(status)) return true;

  const linkedMatches = await db.select({ status: matches.status }).from(matches)
    .where(and(
      eq(matches.bracket_node_id, nodeId),
      inArray(matches.status, ['lobby_open', 'ongoing', 'completed', 'in_progress']),
    ))
    .limit(1);
  if (linkedMatches.length > 0) return true;

  const linkedLobbies = await db.select({ status: lobbies.status }).from(lobbies)
    .innerJoin(matches, eq(matches.lobby_id, lobbies.id))
    .where(and(
      eq(matches.bracket_node_id, nodeId),
      inArray(lobbies.status, ['locked', 'scores_locked', 'closed', 'ongoing']),
    ))
    .limit(1);
  return linkedLobbies.length > 0;
}

type FedNode = {
  id: number;
  index: number;
  next_node_id: number | null;
  loser_next_node_id: number | null;
  state: unknown;
};

/**
 * Matches that receive a team from this one: the winner's and, in double elimination, the loser's.
 * `null` for group matches, which feed no other match. Only hand-made brackets without any link
 * fall back to the position in the tree: in a linked one, no link means it is the last match.
 */
export function nodesFedBy(node: FedNode, bracket: readonly FedNode[]): number[] | null {
  if (asObject(node.state).side === 'group') return null;
  const linked = [node.next_node_id, node.loser_next_node_id].filter((id): id is number => id != null);
  if (linked.length > 0) return linked;
  if (bracket.some((row) => row.next_node_id != null)) return [];
  const next = bracket.find((row) => row.index === Math.floor(node.index / 2) && row.id !== node.id);
  return next ? [next.id] : [];
}

async function childNodesOf(db: Database, nodeId: number): Promise<number[] | null> {
  const [node] = await db.select().from(bracketNodes).where(eq(bracketNodes.id, nodeId)).limit(1);
  if (!node) return null;
  const bracket = await db.select().from(bracketNodes)
    .where(eq(bracketNodes.bracket_id, node.bracket_id))
    .orderBy(asc(bracketNodes.index));
  return nodesFedBy(node, bracket);
}

export async function getMatchCorrections(db: Database, matchId: number): Promise<MatchCorrections> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw DomainError.notFound('Match not found');

  if (!matchFinished(match)) {
    return {
      match_id: matchId,
      locked: false,
      editable: true,
      reason: '',
      next_round_id: null,
      next_bracket_node_id: null,
    };
  }

  if (match.bracket_node_id) {
    const children = await childNodesOf(db, match.bracket_node_id);
    for (const childId of children ?? []) {
      if (!await nodeStarted(db, childId)) continue;
      return {
        match_id: matchId,
        locked: true,
        editable: false,
        reason: 'next_round_started',
        next_round_id: null,
        next_bracket_node_id: childId,
      };
    }
    // Only the matches it feeds can lock a bracket match: rounds without dates all read as ongoing.
    if (children) {
      return {
        match_id: matchId,
        locked: false,
        editable: true,
        reason: '',
        next_round_id: null,
        next_bracket_node_id: null,
      };
    }
  }

  const nextRoundId = await nextRoundAfter(db, match);
  if (nextRoundId && await roundStarted(db, nextRoundId)) {
    return {
      match_id: matchId,
      locked: true,
      editable: false,
      reason: 'next_round_started',
      next_round_id: nextRoundId,
      next_bracket_node_id: null,
    };
  }

  return {
    match_id: matchId,
    locked: false,
    editable: true,
    reason: '',
    next_round_id: nextRoundId,
    next_bracket_node_id: null,
  };
}