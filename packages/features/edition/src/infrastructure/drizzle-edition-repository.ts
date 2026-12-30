import { latestDomainEventVersion } from '@osutourney/audit';
import { appendDomainEvent } from '@osutourney/audit';
import { createJobRun } from '@osutourney/jobs';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '@osutourney/database';
import { compositionTemplates, editions, eligibilityPolicies, phases } from '@osutourney/database/edition';
import type {
  CreateEditionDto,
  CreatePhaseDto,
  UpdateEditionDto,
  UpdatePhaseDto,
} from '@osutourney/contracts/dashboard';
import type { EditionRepository } from '../domain/index.js';
import type { EditionSettingsPatch } from '@osutourney/contracts/stored-edition-settings';

type Writer = Pick<Database, 'update'>;

/** What editions ask the modules that own tournaments, rosters, divisions, rounds and placements. */
export type EditionRepositorySources = {
  tournament(tournamentId: number): Promise<{ logoUrl: string | null; settings: unknown } | undefined>;
  activeStaff(editionIds: number[]): Promise<Array<{
    edition_id: number; roles: unknown; username: string; avatarUrl: string | null;
  }>>;
  player(playerId: number): Promise<{
    id: number; edition_id: number; team_id: number | null; status: string; rank: number | null; profile: unknown;
  } | undefined>;
  updatePlayer(playerId: number, values: { status: string; team_id?: number | null }): Promise<unknown>;
  teamPlacement(editionId: number, teamId: number): Promise<{ id: number; division_id: number } | undefined>;
  movePlacement(placementId: number, divisionId: number, metadata?: Record<string, unknown>): Promise<unknown>;
  divisions(editionId: number): Promise<Array<{ id: number; settings: unknown }>>;
  roundsUnder(divisionIds: number[], phaseIds: number[]): Promise<Array<{
    id: number; phase_id: number | null; division_id: number | null; index: number; name: string;
    startsAt: Date | null; endsAt: Date | null;
  }>>;
  countPendingAppeals(editionId: number): Promise<number>;
  countEntrants(editionId: number): Promise<number>;
  clearStarRatings(tx: Writer, editionId: number): Promise<unknown>;
};

/** Read inside the same UPDATE: the server writes these keys at any moment. */
function keepingStored(incoming: Record<string, unknown>, keys: readonly string[]) {
  const sent = Object.fromEntries(Object.entries(incoming).filter(([key]) => !keys.includes(key)));
  return sql`${JSON.stringify(sent)}::jsonb || coalesce((
    select jsonb_object_agg(key, value) from jsonb_each(coalesce(${editions.settings}, '{}'::jsonb))
    where key in ${[...keys]}
  ), '{}'::jsonb)`;
}

export class DrizzleEditionRepository implements EditionRepository {
  constructor(
    private readonly dbRead: Database,
    private readonly dbWrite: Database,
    private readonly sources: EditionRepositorySources,
  ) {}

  async createWithDefaultPhase(input: CreateEditionDto & { index: number }) {
    return this.dbWrite.transaction(async (tx) => {
      const [edition] = await tx.insert(editions).values(input).returning();
      if (!edition) throw new Error('Failed to create edition');
      const [phase] = await tx.insert(phases).values({
        edition_id: edition.id, index: 0, name: 'Regular', type: 'regular',
      }).returning();
      return { edition, phase };
    });
  }
  async get(id: number) {
    const [edition] = await this.dbRead.select().from(editions).where(eq(editions.id, id)).limit(1);
    const tournament = edition && await this.sources.tournament(edition.tournament_id);
    return edition && tournament ? { edition, tournament } : undefined;
  }
  async listByTournament(tournamentId: number) {
    return this.dbRead.select().from(editions).where(eq(editions.tournament_id, tournamentId)).orderBy(asc(editions.index));
  }
  async listStaffByTournament(tournamentId: number) {
    const rows = await this.dbRead.select({ id: editions.id }).from(editions)
      .where(eq(editions.tournament_id, tournamentId));
    return this.sources.activeStaff(rows.map((row) => row.id));
  }
  async getTournamentBrandSource(tournamentId: number) {
    return this.sources.tournament(tournamentId);
  }
  async listLifecycleCandidates(editionId?: number) {
    const rows = editionId
      ? await this.dbRead.select({
        id: editions.id, status: editions.status, registrationClosesAt: editions.registrationClosesAt,
        startsAt: editions.startsAt, settings: editions.settings,
      }).from(editions).where(eq(editions.id, editionId))
      : await this.dbRead.select({
        id: editions.id, status: editions.status, registrationClosesAt: editions.registrationClosesAt,
        startsAt: editions.startsAt, settings: editions.settings,
      }).from(editions).where(eq(editions.status, 'registration'));
    return rows.map((row) => ({
      ...row,
      settings: (row.settings ?? {}) as Record<string, unknown>,
    }));
  }
  async update(id: number, input: UpdateEditionDto, fromStatus?: string, keepStored?: readonly string[]) {
    const settings = input.settings && keepStored ? keepingStored(input.settings, keepStored) : input.settings;
    const save = async (db: Pick<Database, 'update'>) => {
      const [row] = await db.update(editions)
        .set({ ...input, ...(settings === undefined ? {} : { settings }), version: editions.version })
        .where(and(eq(editions.id, id), fromStatus === undefined ? undefined : eq(editions.status, fromStatus)))
        .returning();
      return row;
    };
    if (input.gamemode === undefined) return save(this.dbWrite);
    return this.dbWrite.transaction(async (tx) => {
      const [before] = await tx.select({ gamemode: editions.gamemode }).from(editions)
        .where(eq(editions.id, id)).for('update');
      const row = await save(tx);
      if (before && before.gamemode !== input.gamemode) {
        // The ratings are of the old mode: the worker (`mappool.refresh-star-ratings`) asks for the new ones.
        await this.sources.clearStarRatings(tx, id);
      }
      return row;
    });
  }
  async mergeSettings(id: number, values: EditionSettingsPatch) {
    const [row] = await this.dbWrite.update(editions).set({
      settings: sql`coalesce(${editions.settings}, '{}'::jsonb) || ${JSON.stringify(values)}::jsonb`,
    }).where(eq(editions.id, id)).returning();
    return row;
  }
  async delete(id: number) { const [row] = await this.dbWrite.delete(editions).where(eq(editions.id, id)).returning(); return row; }
  async createPhase(input: CreatePhaseDto) { const [row] = await this.dbWrite.insert(phases).values(input).returning(); return row; }
  async getPhase(id: number) { const [row] = await this.dbRead.select().from(phases).where(eq(phases.id, id)).limit(1); return row; }
  async updatePhase(id: number, input: UpdatePhaseDto) { const [row] = await this.dbWrite.update(phases).set(input).where(eq(phases.id, id)).returning(); return row; }
  async deletePhase(id: number) { const [row] = await this.dbWrite.delete(phases).where(eq(phases.id, id)).returning(); return row; }
  async listPhases(editionId: number) { return this.dbRead.select().from(phases).where(eq(phases.edition_id, editionId)).orderBy(asc(phases.index)); }
  async createEligibilityPolicy(input: typeof eligibilityPolicies.$inferInsert) { const [row] = await this.dbWrite.insert(eligibilityPolicies).values(input).returning(); return row; }
  async getEligibilityPolicy(id: number) { const [row] = await this.dbRead.select().from(eligibilityPolicies).where(eq(eligibilityPolicies.id, id)).limit(1); return row; }
  async listEligibilityPolicies(editionId: number) { return this.dbRead.select().from(eligibilityPolicies).where(eq(eligibilityPolicies.edition_id, editionId)); }
  async updateEligibilityPolicy(id: number, input: Partial<typeof eligibilityPolicies.$inferInsert>) { const [row] = await this.dbWrite.update(eligibilityPolicies).set(input).where(eq(eligibilityPolicies.id, id)).returning(); return row; }
  async deleteEligibilityPolicy(id: number) { const [row] = await this.dbWrite.delete(eligibilityPolicies).where(eq(eligibilityPolicies.id, id)).returning(); return row; }
  async createCompositionTemplate(input: typeof compositionTemplates.$inferInsert) { const [row] = await this.dbWrite.insert(compositionTemplates).values(input).returning(); return row; }
  async getCompositionTemplate(id: number) { const [row] = await this.dbRead.select().from(compositionTemplates).where(eq(compositionTemplates.id, id)).limit(1); return row; }
  async listCompositionTemplates(editionId: number) { return this.dbRead.select().from(compositionTemplates).where(eq(compositionTemplates.edition_id, editionId)); }
  async listCompositionTemplatesGlobal() {
    return this.dbRead.select().from(compositionTemplates).orderBy(desc(compositionTemplates.createdAt));
  }
  async updateCompositionTemplate(id: number, input: Partial<typeof compositionTemplates.$inferInsert>) { const [row] = await this.dbWrite.update(compositionTemplates).set(input).where(eq(compositionTemplates.id, id)).returning(); return row; }
  async deleteCompositionTemplate(id: number) { const [row] = await this.dbWrite.delete(compositionTemplates).where(eq(compositionTemplates.id, id)).returning(); return row; }
  async getPlayerForEligibility(playerId: number) {
    const row = await this.sources.player(playerId);
    if (!row) return undefined;
    return { ...row, profile: (row.profile ?? {}) as Record<string, unknown> };
  }
  async updatePlayerEligibilityStatus(playerId: number, status: string, team_id?: number | null) {
    return this.sources.updatePlayer(playerId, { status, ...(team_id === undefined ? {} : { team_id }) });
  }
  async getTeamPlacement(editionId: number, teamId: number) {
    return this.sources.teamPlacement(editionId, teamId);
  }
  async listTournamentDivisionsForEdition(editionId: number) {
    return (await this.sources.divisions(editionId)).map((row) => ({
      id: row.id,
      settings: (row.settings ?? {}) as Record<string, unknown>,
    }));
  }
  async updateTeamPlacementDivision(placementId: number, division_id: number, metadata?: Record<string, unknown>) {
    return this.sources.movePlacement(placementId, division_id, metadata);
  }
  async listRoundsByEdition(editionId: number) {
    const [phaseRows, divisionRows] = await Promise.all([
      this.listPhases(editionId), this.sources.divisions(editionId),
    ]);
    const rows = await this.sources.roundsUnder(
      divisionRows.map((row) => row.id), phaseRows.map((row) => row.id),
    );
    return rows.map(({ id, phase_id, division_id, index, name, startsAt, endsAt }) => (
      { id, phase_id, division_id, index, name, startsAt, endsAt }));
  }
  async recordDiscordSetupApply(editionId: number, input: Record<string, unknown>, output: Record<string, unknown>) {
    return this.dbWrite.transaction(async (tx) => {
      const last = await latestDomainEventVersion(tx, String(editionId));
      const [run] = await createJobRun(tx, {
        jobName: 'discord.setup.apply', status: 'completed', attempts: 1, input, output, finishedAt: new Date(),
      });
      await appendDomainEvent(tx, {
        aggregateType: 'edition',
        aggregateId: String(editionId),
        type: 'discord.setup.apply.requested',
        version: last + 1,
        payload: input,
        metadata: { edition_id: editionId, job_run_id: run?.id },
      });
      return run;
    });
  }
  async countPendingScreeningAppeals(editionId: number) {
    return this.sources.countPendingAppeals(editionId);
  }
  async countEntrants(editionId: number) {
    return this.sources.countEntrants(editionId);
  }
  async recordLifecycleRefresh(editionId: number | undefined, output: Record<string, unknown>) {
    return this.dbWrite.transaction(async (tx) => {
      const [run] = await createJobRun(tx, {
        jobName: 'edition.lifecycle', status: 'completed', attempts: 1,
        input: { edition_id: editionId ?? null }, output, finishedAt: new Date(),
      });
      if (editionId) {
        const last = await latestDomainEventVersion(tx, String(editionId), 'edition');
        await appendDomainEvent(tx, {
          aggregateType: 'edition',
          aggregateId: String(editionId),
          type: 'edition.lifecycle.refreshed',
          version: last + 1,
          payload: output,
          metadata: { edition_id: editionId, job_run_id: run?.id },
        });
      }
      return run;
    });
  }
}

/** Callers get the port, never the class. */
export function createEditionRepository(...args: ConstructorParameters<typeof DrizzleEditionRepository>): EditionRepository {
  return new DrizzleEditionRepository(...args);
}
