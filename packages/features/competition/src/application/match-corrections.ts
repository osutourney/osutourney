import type { CompetitionStore } from '../domain/competition-store.js';
import type { MatchRecord } from '../domain/competition-records.js';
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

const STARTED_MATCH = ['lobby_open', 'ongoing', 'completed', 'in_progress'];
const STARTED_LOBBY = ['locked', 'scores_locked', 'closed', 'ongoing'];

async function roundStarted(store: CompetitionStore, roundId: number): Promise<boolean> {
  const [round] = await store.listRounds([roundId]);
  if (!round) return false;
  const status = String(asObject(round.settings).status ?? '');
  if (status === 'ongoing' || status === 'finished') return true;

  const matchRows = await store.listRoundMatches(roundId);
  if (matchRows.some((match) => STARTED_MATCH.includes(match.status))) return true;

  const lobbyRows = await store.listLobbiesOfRounds([roundId]);
  return lobbyRows.some((lobby) => STARTED_LOBBY.includes(lobby.status));
}

/** Next enabled round of the same division. */
async function nextRoundAfter(store: CompetitionStore, match: MatchRecord): Promise<number | null> {
  if (!match.round_id) return null;
  const current = await store.findRound(match.round_id);
  const editionId = current?.divisionEditionId ?? current?.phaseEditionId;
  if (!current || editionId == null) return null;

  const enabled = (await store.listEditionRounds(editionId, 'index'))
    .filter((round) => round.division_id === current.round.division_id)
    .filter((round) => asObject(round.settings).enabled !== false);
  const idx = enabled.findIndex((round) => round.id === current.round.id);
  if (idx < 0 || idx + 1 >= enabled.length) return null;
  return enabled[idx + 1]!.id;
}

async function nodeStarted(store: CompetitionStore, nodeId: number): Promise<boolean> {
  const node = await store.findNode(nodeId);
  if (!node) return false;
  const status = String(asObject(node.state).status ?? '');
  if (['ongoing', 'in_progress', 'completed', 'finished'].includes(status)) return true;

  const linkedMatches = await store.listNodeMatches([nodeId]);
  if (linkedMatches.some((match) => STARTED_MATCH.includes(match.status))) return true;

  const linkedLobbies = await store.listLobbies(linkedMatches.flatMap((match) => match.lobby_id ?? []));
  return linkedLobbies.some((lobby) => STARTED_LOBBY.includes(lobby.status));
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

async function childNodesOf(store: CompetitionStore, nodeId: number): Promise<number[] | null> {
  const node = await store.findNode(nodeId);
  if (!node) return null;
  const bracket = await store.listNodes([node.bracket_id]);
  return nodesFedBy(node, bracket);
}

export async function getMatchCorrections(store: CompetitionStore, matchId: number): Promise<MatchCorrections> {
  const match = await store.findMatch(matchId);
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
    const children = await childNodesOf(store, match.bracket_node_id);
    for (const childId of children ?? []) {
      if (!await nodeStarted(store, childId)) continue;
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

  const nextRoundId = await nextRoundAfter(store, match);
  if (nextRoundId && await roundStarted(store, nextRoundId)) {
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