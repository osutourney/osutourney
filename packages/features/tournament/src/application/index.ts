import type { AuditWriter } from '@osutourney/audit';
import type {
  CreateDivisionDto,
  CreateTournamentDto,
  UpdateDivisionDto,
  UpdateTournamentDto,
} from '@osutourney/contracts/dashboard';
import {
  assertDivisionOwned,
  prepareDivisionCreate,
  prepareDivisionUpdate,
  presentDivision,
  validateDivisionOrder,
  type DivisionRepository,
  type TournamentRepository,
} from '../domain/index.js';
import { DomainError } from '@osutourney/domain-kit';

export const getTournament = (repo: TournamentRepository, id: number) => repo.get(id);
export const listTournamentsByGuild = (repo: TournamentRepository, guildId: string) => repo.listByGuild(guildId);
export {
  buildTournamentCards,
  listMyTournamentCards,
  listTournamentTryoutsPublic,
  searchTournamentsPublic,
} from './site-directory.js';
export {
  isNumericSidRef,
  isUuidRef,
  resolveEditionId,
  resolveTournamentId,
} from './resolve-public-id.js';
export * from './division-assignment.js';
export { listMyTeamCards } from './my-teams.js';

export async function getDivision(repo: DivisionRepository, id: number) {
  return presentDivision(await repo.get(id));
}

export async function listDivisions(repo: DivisionRepository, editionId: number) {
  return (await repo.listByEdition(editionId)).map((row) => presentDivision(row)!);
}

async function audited(audit: AuditWriter, action: string, entityType: string, result: unknown, actor_id?: string) {
  const entityId = typeof result === 'object' && result && 'id' in result ? String(result.id) : undefined;
  await audit({ actor_id, action, entityType, entityId, after: result });
  return result;
}

export async function createTournament(
  repo: TournamentRepository, audit: AuditWriter, input: CreateTournamentDto & { ownerUserId: number | null }, actor_id?: string,
) {
  return audited(audit, 'tournament.create', 'tournament', await repo.create(input), actor_id);
}
export async function updateTournament(repo: TournamentRepository, audit: AuditWriter, id: number, input: UpdateTournamentDto, actor_id?: string) {
  return audited(audit, 'tournament.update', 'tournament', await repo.update(id, input), actor_id);
}
export async function deleteTournament(repo: TournamentRepository, audit: AuditWriter, id: number, actor_id?: string) {
  return audited(audit, 'tournament.delete', 'tournament', await repo.delete(id), actor_id);
}

export async function createDivision(repo: DivisionRepository, audit: AuditWriter, input: CreateDivisionDto, actor_id?: string) {
  const siblings = await repo.listByEdition(input.edition_id);
  const prepared = prepareDivisionCreate(input, siblings);
  const created = await repo.create(prepared);
  return audited(audit, 'division.create', 'division', presentDivision(created as never) ?? created, actor_id);
}

export async function updateDivision(repo: DivisionRepository, audit: AuditWriter, id: number, input: UpdateDivisionDto, actor_id?: string) {
  const current = await repo.get(id);
  if (!current) throw DomainError.notFound('Division not found');
  const siblings = await repo.listByEdition(current.edition_id);
  const prepared = prepareDivisionUpdate(current, input, siblings);
  const updated = await repo.update(id, prepared);
  return audited(audit, 'division.update', 'division', presentDivision(updated as never) ?? updated, actor_id);
}

export async function deleteDivision(repo: DivisionRepository, audit: AuditWriter, id: number, actor_id?: string) {
  const current = await repo.get(id);
  if (!current) throw DomainError.notFound('Division not found');
  // Its rounds and brackets go with it, and players and teams lose their assignment.
  if (await repo.isEditionUnderway(current.edition_id)) {
    throw DomainError.conflict('A division cannot be deleted once the tournament has started');
  }
  return audited(audit, 'division.delete', 'division', await repo.delete(id), actor_id);
}

export async function reorderDivisions(repo: DivisionRepository, audit: AuditWriter, editionId: number, ids: number[], actor_id?: string) {
  const existing = await repo.listByEdition(editionId);
  validateDivisionOrder(existing.map((division) => division.id), ids);
  await repo.reorder(editionId, ids);
  await audit({ actor_id, action: 'division.reorder', entityType: 'edition', entityId: String(editionId), after: { divisionIds: ids } });
  return listDivisions(repo, editionId);
}

export async function ensureDefaultDivision(
  repo: DivisionRepository, audit: AuditWriter, editionId: number, actor_id?: string,
) {
  const existing = await repo.findDefault(editionId);
  if (existing) return presentDivision(existing);
  return createDivision(repo, audit, {
    edition_id: editionId,
    name: 'Main',
    slug: 'main',
    level: 1,
    isDefault: true,
    settings: {},
    active: true,
  }, actor_id);
}

export async function assertOwnedDivision(repo: DivisionRepository, id: number, editionId: number) {
  return presentDivision(assertDivisionOwned(await repo.get(id), editionId));
}
export * from './division-mode.js';
