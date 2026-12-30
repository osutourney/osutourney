import { createAuditWriter } from '@osutourney/audit';
import { createCompetitionStore, ensureDivisionRounds, refreshEditionCompetition } from '@osutourney/competition';
import { loadApiEnv } from '@osutourney/config';
import type { Database } from '@osutourney/database';
import { createLogger } from '@osutourney/observability';
import { competitionSources } from '@osutourney/wiring';

const log = createLogger('api:competition-observer', loadApiEnv().LOG_LEVEL);

/**
 * What follows a change that moves round statuses or brackets. Controllers say what happened; this
 * decides what it triggers. It runs inside the request, so the answer already shows the result.
 */
export class CompetitionObserver {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

  /** A round or a stage changed. The change is saved, so a failed refresh does not fail the request. */
  async stagesChanged(editionId: number | null) {
    if (editionId != null) await this.tolerate('competition.refresh_failed', { editionId }, () => this.refresh(editionId));
  }

  /** Going active starts the rounds with the edition (or by their dates); completing finishes them. */
  async editionStatusChanged(editionId: number) {
    await this.tolerate('edition.competition_refresh_failed', { editionId }, () => this.refresh(editionId));
  }

  /** A new division starts with its rounds and an up-to-date bracket. */
  async divisionAdded(editionId: number, divisionId: number | undefined) {
    if (divisionId == null) return;
    await this.tolerate('division.auto_rounds_failed', { editionId, divisionId }, async () => {
      await ensureDivisionRounds(this.read(), this.write(), this.audit(), divisionId);
      await this.refresh(editionId);
    });
  }

  /** Teams or players moved between divisions: a failed refresh fails the request. */
  assignmentChanged(editionId: number) {
    return this.refresh(editionId);
  }

  private read() { return createCompetitionStore(this.dbRead, competitionSources); }
  private write() { return createCompetitionStore(this.dbWrite, competitionSources); }
  private audit() { return createAuditWriter(this.dbWrite); }

  private refresh(editionId: number) {
    return refreshEditionCompetition(this.read(), this.write(), this.audit(), editionId);
  }

  private async tolerate(event: string, context: Record<string, unknown>, run: () => Promise<unknown>) {
    try {
      await run();
    } catch (error) {
      log.warn(event, { ...context, error: String(error) });
    }
  }
}
