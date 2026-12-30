import type { ProductSources } from './infrastructure/sources.js';
import { rescheduleLobbies, rescheduleMatchesOfLobbies } from '@osutourney/competition';
import type { DbPair } from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { asObject } from './team-sheet-fields.js';

type Reader = Pick<DbPair['dbRead'], 'select'>;
type Writer = Pick<DbPair['dbWrite'], 'select' | 'update'>;

/** Lobbies that were already played (or are being played) keep the time they had. */
const MOVABLE_LOBBY = 'scheduled';

export type ProposalNode = { id: number; teamIds: number[]; decided: boolean };

function toNode(row: { id: number; state: unknown }): ProposalNode {
  const state = asObject(row.state);
  return {
    id: row.id,
    teamIds: [state.home_team_id, state.away_team_id].map(Number).filter((id) => id > 0),
    decided: Number(state.winner_team_id) > 0,
  };
}

export async function proposalNode(
  db: Reader, sources: ProductSources, editionId: number, nodeId: number,
): Promise<ProposalNode> {
  const [row] = await sources.editionNodes(db, editionId, nodeId);
  if (!row) throw DomainError.notFound('Match not found in this edition');
  return toNode(row);
}

/** The first match of the team that still has to be played, once both rivals are known. */
export function nextMatchOf(nodes: readonly ProposalNode[], teamId: number): ProposalNode | undefined {
  return nodes.find((node) => !node.decided && node.teamIds.length === 2 && node.teamIds.includes(teamId));
}

/** The match a proposal is about: the one it names, else the next one of the team. */
export async function resolveProposalNode(
  db: Reader,
  sources: ProductSources,
  editionId: number,
  teamId: number,
  nodeId?: number | null,
): Promise<ProposalNode> {
  if (nodeId == null) {
    const next = nextMatchOf((await sources.editionNodes(db, editionId)).map(toNode), teamId);
    if (!next) throw DomainError.invalid('Your team has no pending match');
    return next;
  }
  const node = await proposalNode(db, sources, editionId, nodeId);
  if (!node.teamIds.includes(teamId)) throw DomainError.forbidden('Your team does not play that match');
  if (node.decided) throw DomainError.invalid('That match is already decided');
  return node;
}

/** Moves the lobbies of the match (both of them in an async one) that were not played yet. */
export async function scheduleNode(
  tx: Writer, sources: ProductSources, editionId: number, nodeId: number, scheduledAt: Date,
): Promise<void> {
  const node = await proposalNode(tx, sources, editionId, nodeId);
  if (node.decided) throw DomainError.invalid('That match is already decided');
  const updatedAt = new Date();
  const rows = await sources.nodeLobbies(tx, editionId, nodeId);
  const movable = rows.filter((row) => row.status === MOVABLE_LOBBY).map((row) => row.id);
  if (movable.length === 0) throw DomainError.invalid('That match has no lobby left to schedule');
  await rescheduleLobbies(tx, movable, scheduledAt, updatedAt);
  await rescheduleMatchesOfLobbies(tx, editionId, movable, scheduledAt, updatedAt);
}
