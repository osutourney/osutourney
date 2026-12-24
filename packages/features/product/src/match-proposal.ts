import {
  bracketNodes, brackets, divisions, lobbies, matches, phases, rounds, type DbPair,
} from '@osutourney/database';
import { DomainError } from '@osutourney/domain-kit';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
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

/** Matches of one edition; brackets hang from a division, or from a phase in old editions. */
function nodesOfEdition(db: Reader, editionId: number, nodeId?: number) {
  return db.select({ id: bracketNodes.id, state: bracketNodes.state })
    .from(bracketNodes)
    .innerJoin(brackets, eq(bracketNodes.bracket_id, brackets.id))
    .leftJoin(divisions, eq(brackets.division_id, divisions.id))
    .leftJoin(phases, eq(brackets.phase_id, phases.id))
    .leftJoin(rounds, eq(bracketNodes.round_id, rounds.id))
    .where(and(
      or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId)),
      nodeId == null ? undefined : eq(bracketNodes.id, nodeId),
    ))
    .orderBy(asc(rounds.index), asc(bracketNodes.index));
}

export async function proposalNode(db: Reader, editionId: number, nodeId: number): Promise<ProposalNode> {
  const [row] = await nodesOfEdition(db, editionId, nodeId);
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
  editionId: number,
  teamId: number,
  nodeId?: number | null,
): Promise<ProposalNode> {
  if (nodeId == null) {
    const next = nextMatchOf((await nodesOfEdition(db, editionId)).map(toNode), teamId);
    if (!next) throw DomainError.invalid('Your team has no pending match');
    return next;
  }
  const node = await proposalNode(db, editionId, nodeId);
  if (!node.teamIds.includes(teamId)) throw DomainError.forbidden('Your team does not play that match');
  if (node.decided) throw DomainError.invalid('That match is already decided');
  return node;
}

/** Moves the lobbies of the match (both of them in an async one) that were not played yet. */
export async function scheduleNode(tx: Writer, editionId: number, nodeId: number, scheduledAt: Date): Promise<void> {
  const node = await proposalNode(tx, editionId, nodeId);
  if (node.decided) throw DomainError.invalid('That match is already decided');
  const updatedAt = new Date();
  const rows = await tx.select({ id: lobbies.id, status: lobbies.status }).from(lobbies).where(and(
    eq(lobbies.edition_id, editionId),
    sql`${lobbies.settings}->>'bracket_node_id' = ${String(nodeId)}`,
  ));
  const movable = rows.filter((row) => row.status === MOVABLE_LOBBY).map((row) => row.id);
  if (movable.length === 0) throw DomainError.invalid('That match has no lobby left to schedule');
  await tx.update(lobbies).set({ scheduledAt, updatedAt }).where(inArray(lobbies.id, movable));
  await tx.update(matches).set({ scheduledAt, updatedAt })
    .where(and(eq(matches.edition_id, editionId), inArray(matches.lobby_id, movable)));
}
