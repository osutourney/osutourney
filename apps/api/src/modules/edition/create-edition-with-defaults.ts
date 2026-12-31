import { editionRepository } from './edition-repository.js';
import { divisionRepository } from '../tournament/tournament-sources.js';
import type { AuditWriter } from '@osutourney/audit';
import type { CreateEditionDto } from '@osutourney/contracts/dashboard';
import type { Database } from '@osutourney/database';
import { createEdition, readLatestEditionId } from '@osutourney/edition';
import { RosterError, StaffRole, type RosterService } from '@osutourney/roster';
import { ensureDefaultDivision } from '@osutourney/tournament';
import { divisionModeSources, isSingleDivisionEdition } from '@osutourney/wiring';

/** An edition with what it needs to be usable, from the dashboard and from the bot alike. */
export async function createEditionWithDefaults(
  deps: { dbRead: Database; dbWrite: Database; roster: RosterService; audit: AuditWriter },
  input: CreateEditionDto,
  actor?: { id: number; auditId: string },
) {
  // The tournament keeps working the way its last edition did: one division or several.
  const previousId = await readLatestEditionId(deps.dbWrite, input.tournament_id);
  const single = previousId != null && await isSingleDivisionEdition(deps.dbWrite, previousId);
  const result = await createEdition(
    editionRepository(deps.dbRead, deps.dbWrite), deps.audit,
    // Editions are born as drafts: opening one takes a license, and that happens on the status change.
    { ...input, status: 'draft' }, actor?.auditId,
  ) as { edition?: { id?: number; name?: string }; phase?: unknown };
  const editionId = result?.edition?.id;
  if (editionId == null) return result;
  // Every edition starts with a default Main division (assignment SoT).
  await ensureDefaultDivision(
    divisionRepository(deps.dbRead, deps.dbWrite), deps.audit, editionId, actor?.auditId,
  );
  if (single) await divisionModeSources(deps.dbWrite).setMultiDivision(editionId, false);
  if (actor) {
    try {
      await deps.roster.createStaffMember({
        edition_id: editionId, user_id: actor.id, roles: [StaffRole.Host], permissions: [], regionCodes: [],
      });
    } catch (error) {
      // Concurrent create or already host — edition itself succeeded.
      if (!(error instanceof RosterError) || error.code !== 'DUPLICATE') throw error;
    }
  }
  return result;
}
