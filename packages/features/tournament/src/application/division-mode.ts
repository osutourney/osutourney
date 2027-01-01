import type { AuditWriter } from '@osutourney/audit';
import type { SetDivisionModeDto } from '@osutourney/contracts/divisions';
import { DomainError } from '@osutourney/domain-kit';
import type { DivisionRepository } from '../domain/index.js';

/** What changing the mode asks the modules that own editions, rosters and matches. */
export type DivisionModeSources = {
  editionStatus(editionId: number): Promise<string | undefined>;
  /** Teams, players, staff and team drafts of those divisions go to `toId`. */
  moveRoster(editionId: number, fromIds: number[], toId: number): Promise<void>;
  /** Lobbies and matches of those divisions. Rounds and brackets go with the division row. */
  deleteDivisionPlay(divisionIds: number[]): Promise<void>;
  setMultiDivision(editionId: number, multiDivision: boolean): Promise<void>;
};

/**
 * Switches an edition between one division and several, until the competition starts. Going back to
 * one keeps the chosen division: everyone moves there and the others are deleted with what they hold.
 * Every step can run again, so a failed call is retried as a whole.
 */
export async function setDivisionMode(
  repo: DivisionRepository,
  sources: DivisionModeSources,
  audit: AuditWriter,
  input: SetDivisionModeDto,
  actor_id?: string,
) {
  const status = await sources.editionStatus(input.edition_id);
  if (status === undefined) throw DomainError.notFound('Edition not found');
  if (await repo.isEditionUnderway(input.edition_id)) {
    throw DomainError.conflict('Divisions cannot change once the tournament has started');
  }

  let removed: number[] = [];
  let kept: number | undefined;
  if (!input.multiDivision) {
    const divisions = await repo.listByEdition(input.edition_id);
    const onlyDivision = divisions.length === 1 ? divisions[0] : undefined;
    const keep = input.keep_division_id == null
      ? onlyDivision
      : divisions.find((division) => division.id === input.keep_division_id);
    if (divisions.length > 0 && !keep) throw DomainError.invalid('Choose which division of this edition to keep');
    if (keep) {
      kept = keep.id;
      removed = divisions.filter((division) => division.id !== keep.id).map((division) => division.id);
      if (removed.length > 0) {
        await sources.moveRoster(input.edition_id, removed, keep.id);
        await sources.deleteDivisionPlay(removed);
        for (const id of removed) await repo.delete(id);
      }
      await repo.update(keep.id, { settings: { ...(keep.settings ?? {}), isDefault: true } });
    }
  }

  await sources.setMultiDivision(input.edition_id, input.multiDivision);
  const result = { multiDivision: input.multiDivision, keptDivisionId: kept ?? null, removedDivisionIds: removed };
  await audit({
    actor_id,
    action: 'edition.divisions.mode',
    entityType: 'edition',
    entityId: String(input.edition_id),
    after: result,
  });
  return result;
}
