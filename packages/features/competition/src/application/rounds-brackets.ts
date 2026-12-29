import type { AuditWriter } from '@osutourney/audit';
import type {
  CreateBracketDto, CreateBracketNodeDto, CreateRoundDto, ForfeitSide,
  PatchBracketNodeDto, UpdateBracketDto, UpdateRoundDto,
} from '@osutourney/contracts';
import {
  propagatedState, resolveForfeitWinner, type BracketRepository, type RoundRepository,
} from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

async function audited(audit: AuditWriter, action: string, entityType: string, result: unknown, actor_id?: string) {
  const entityId = typeof result === 'object' && result && 'id' in result ? String(result.id) : undefined;
  await audit({ actor_id, action, entityType, entityId, after: result });
  return result;
}

export const getRound = (repo: RoundRepository, id: number) => repo.get(id);
export const listRoundsByPhase = (repo: RoundRepository, phaseId: number) => repo.listByPhase(phaseId);
export const listRoundsByDivision = (repo: RoundRepository, divisionId: number) => repo.listByDivision(divisionId);
export const listRoundsByEdition = (repo: RoundRepository, editionId: number) => repo.listByEdition(editionId);
export const createRound = async (repo: RoundRepository, audit: AuditWriter, input: CreateRoundDto, actor?: string) => {
  // A round belongs to an edition only through one of them.
  if (!input.division_id && !input.phase_id) throw DomainError.invalid('division_id is required');
  return audited(audit, 'round.create', 'round', await repo.create(input), actor);
};
export const updateRound = async (repo: RoundRepository, audit: AuditWriter, id: number, input: UpdateRoundDto, actor?: string) =>
  audited(audit, 'round.update', 'round', await repo.update(id, input), actor);
export const deleteRound = async (repo: RoundRepository, audit: AuditWriter, id: number, actor?: string) =>
  audited(audit, 'round.delete', 'round', await repo.delete(id), actor);

export const getBracket = (repo: BracketRepository, id: number) => repo.get(id);
export const listBracketsByPhase = (repo: BracketRepository, phaseId: number) => repo.listByPhase(phaseId);
export const listBracketsByDivision = (repo: BracketRepository, divisionId: number) => repo.listByDivision(divisionId);
export const createBracket = async (repo: BracketRepository, audit: AuditWriter, input: CreateBracketDto, actor?: string) =>
  audited(audit, 'bracket.create', 'bracket', await repo.create(input), actor);
export const updateBracket = async (repo: BracketRepository, audit: AuditWriter, id: number, input: UpdateBracketDto, actor?: string) =>
  audited(audit, 'bracket.update', 'bracket', await repo.update(id, input), actor);
export const deleteBracket = async (repo: BracketRepository, audit: AuditWriter, id: number, actor?: string) =>
  audited(audit, 'bracket.delete', 'bracket', await repo.delete(id), actor);
export const createBracketNode = async (repo: BracketRepository, audit: AuditWriter, input: CreateBracketNodeDto, actor?: string) =>
  audited(audit, 'bracket-node.create', 'bracket-node', await repo.createNode(input), actor);

export async function patchBracketNode(
  repo: BracketRepository,
  audit: AuditWriter,
  nodeId: number,
  input: PatchBracketNodeDto,
  actor?: string,
) {
  const node = await repo.getNode(nodeId);
  if (!node) throw DomainError.notFound('Bracket node not found');
  const updated = await repo.updateNodeState(nodeId, {
    ...node.state,
    ...(input.state ?? {}),
  });
  return audited(audit, 'bracket-node.patch', 'bracket-node', updated, actor);
}

export async function advanceBracketNode(
  repo: BracketRepository,
  audit: AuditWriter,
  nodeId: number,
  winnerTeamId: number,
  actor?: string,
) {
  const node = await repo.getNode(nodeId);
  if (!node) throw DomainError.notFound('Bracket node not found');
  const teams = [node.state.home_team_id, node.state.away_team_id];
  if (!teams.includes(winnerTeamId)) throw DomainError.invalid('Winner must be a team in the bracket node');

  const updated = await repo.updateNodeState(node.id, { ...node.state, winner_team_id: winnerTeamId });
  if (node.next_node_id) {
    const target = await repo.getNode(node.next_node_id);
    if (!target) throw DomainError.notFound('Winner target bracket node not found');
    const next = propagatedState(node, target, winnerTeamId);
    if (target.state.side === 'grand_reset') {
      // The winners-side team (home) had no loss yet: if it wins, the second final is not played.
      const skipped = winnerTeamId === node.state.home_team_id;
      next.skipped = skipped;
      // Saving the same winner again must not erase a second final that was already played.
      const sameWinner = node.state.winner_team_id === winnerTeamId && target.state.skipped !== true;
      next.winner_team_id = skipped ? winnerTeamId : sameWinner ? target.state.winner_team_id ?? null : null;
    }
    await repo.updateNodeState(target.id, next);
  }
  if (node.loser_next_node_id) {
    const target = await repo.getNode(node.loser_next_node_id);
    if (!target) throw DomainError.notFound('Loser target bracket node not found');
    await repo.updateNodeState(target.id, propagatedState(node, target, winnerTeamId, true));
  }
  return audited(audit, 'bracket-node.advance', 'bracket-node', updated, actor);
}

/** `side` is the forfeiting (losing) side; winner is resolved then advanced. */
export async function forfeitBracketNode(
  repo: BracketRepository,
  audit: AuditWriter,
  nodeId: number,
  side: ForfeitSide,
  actor?: string,
) {
  const node = await repo.getNode(nodeId);
  if (!node) throw DomainError.notFound('Bracket node not found');
  if (node.state.winner_team_id) throw DomainError.conflict('Bracket node already has a winner');

  const winnerTeamId = resolveForfeitWinner(
    typeof node.state.home_team_id === 'number' ? node.state.home_team_id : undefined,
    typeof node.state.away_team_id === 'number' ? node.state.away_team_id : undefined,
    side,
  );
  const marked = await repo.updateNodeState(node.id, {
    ...node.state,
    winner_team_id: winnerTeamId,
    forfeit: true,
    forfeiting_side: side,
  });
  await audited(audit, 'bracket-node.forfeit', 'bracket-node', marked, actor);
  return advanceBracketNode(repo, audit, nodeId, winnerTeamId, actor);
}
