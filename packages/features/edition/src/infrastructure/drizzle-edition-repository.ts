import { updatePlayer } from '@osutourney/roster';
import { clearStarRatingsOfEdition } from '@osutourney/mappool';
import { updatePlacement } from '@osutourney/ladder';
import { appendDomainEvent } from '@osutourney/audit';
import { createJobRun } from '@osutourney/jobs';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  beatmaps, compositionTemplates, divisions, domainEvents, editionPlacements, editions, eligibilityPolicies,
  mappools, phases, players, rounds, screenings, staffMembers, tournaments, users, type Database,
} from '@osutourney/database';
import type {
  CreateEditionDto,
  CreatePhaseDto,
  UpdateEditionDto,
  UpdatePhaseDto,
} from '@osutourney/contracts/dashboard';
import type { EditionRepository } from '../domain/index.js';

export class DrizzleEditionRepository implements EditionRepository {
  constructor(private readonly dbRead: Database, private readonly dbWrite: Database) {}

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
    const [row] = await this.dbRead.select({ edition: editions, tournament: tournaments })
      .from(editions).innerJoin(tournaments, eq(editions.tournament_id, tournaments.id))
      .where(eq(editions.id, id)).limit(1);
    return row;
  }
  async listByTournament(tournamentId: number) {
    return this.dbRead.select().from(editions).where(eq(editions.tournament_id, tournamentId)).orderBy(asc(editions.index));
  }
  async listStaffByTournament(tournamentId: number) {
    return this.dbRead.select({
      edition_id: staffMembers.edition_id,
      roles: staffMembers.roles,
      username: users.username,
      avatarUrl: users.avatarUrl,
    }).from(staffMembers)
      .innerJoin(editions, eq(editions.id, staffMembers.edition_id))
      .innerJoin(users, eq(users.id, staffMembers.user_id))
      .where(and(eq(editions.tournament_id, tournamentId), eq(staffMembers.active, true)));
  }
  async getTournamentBrandSource(tournamentId: number) {
    const [row] = await this.dbRead.select({ logoUrl: tournaments.logoUrl, settings: tournaments.settings })
      .from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
    return row;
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
  async update(id: number, input: UpdateEditionDto, fromStatus?: string) {
    const save = async (db: Pick<Database, 'update'>) => {
      const [row] = await db.update(editions).set({ ...input, version: editions.version })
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
        await clearStarRatingsOfEdition(tx, id);
      }
      return row;
    });
  }
  async mergeSettings(id: number, values: Record<string, unknown>) {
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
    const [row] = await this.dbRead.select({
      id: players.id,
      edition_id: players.edition_id,
      team_id: players.team_id,
      status: players.status,
      rank: players.rank,
      profile: players.profile,
    }).from(players).where(eq(players.id, playerId)).limit(1);
    if (!row) return undefined;
    return { ...row, profile: (row.profile ?? {}) as Record<string, unknown> };
  }
  async updatePlayerEligibilityStatus(playerId: number, status: string, team_id?: number | null) {
    const [row] = await updatePlayer(this.dbWrite, playerId, {
      status,
      ...(team_id === undefined ? {} : { team_id }),
    }).returning();
    return row;
  }
  async getTeamPlacement(editionId: number, teamId: number) {
    const [row] = await this.dbRead.select({
      id: editionPlacements.id,
      division_id: editionPlacements.division_id,
    }).from(editionPlacements).where(and(
      eq(editionPlacements.edition_id, editionId),
      eq(editionPlacements.team_id, teamId),
    )).limit(1);
    return row;
  }
  async listTournamentDivisionsForEdition(editionId: number) {
    const rows = await this.dbRead.select({
      id: divisions.id,
      settings: divisions.settings,
    }).from(divisions).where(eq(divisions.edition_id, editionId));
    return rows.map((row) => ({
      id: row.id,
      settings: (row.settings ?? {}) as Record<string, unknown>,
    }));
  }
  async updateTeamPlacementDivision(placementId: number, division_id: number, metadata?: Record<string, unknown>) {
    const [current] = await this.dbRead.select().from(editionPlacements)
      .where(eq(editionPlacements.id, placementId)).limit(1);
    if (!current) throw new Error('Placement not found');
    const [row] = await updatePlacement(this.dbWrite, placementId, {
      division_id,
      metadata: { ...(current.metadata as Record<string, unknown> ?? {}), ...metadata },
    }).returning();
    return row;
  }
  async listRoundsByEdition(editionId: number) {
    return this.dbRead.select({
      id: rounds.id, phase_id: rounds.phase_id, division_id: rounds.division_id,
      index: rounds.index, name: rounds.name, startsAt: rounds.startsAt, endsAt: rounds.endsAt,
    }).from(rounds)
      .leftJoin(phases, eq(rounds.phase_id, phases.id))
      .leftJoin(divisions, eq(rounds.division_id, divisions.id))
      .where(or(eq(divisions.edition_id, editionId), eq(phases.edition_id, editionId)))
      .orderBy(asc(rounds.index));
  }
  async recordDiscordSetupApply(editionId: number, input: Record<string, unknown>, output: Record<string, unknown>) {
    return this.dbWrite.transaction(async (tx) => {
      const [last] = await tx.select({ version: domainEvents.version }).from(domainEvents)
        .where(eq(domainEvents.aggregateId, String(editionId))).orderBy(desc(domainEvents.version)).limit(1);
      const [run] = await createJobRun(tx, {
        jobName: 'discord.setup.apply', status: 'completed', attempts: 1, input, output, finishedAt: new Date(),
      });
      await appendDomainEvent(tx, {
        aggregateType: 'edition',
        aggregateId: String(editionId),
        type: 'discord.setup.apply.requested',
        version: (last?.version ?? 0) + 1,
        payload: input,
        metadata: { edition_id: editionId, job_run_id: run?.id },
      });
      return run;
    });
  }
  async countPendingScreeningAppeals(editionId: number) {
    const [row] = await this.dbWrite.select({ total: count() }).from(screenings)
      .where(and(eq(screenings.edition_id, editionId), eq(screenings.appealStatus, 'pending')));
    return row?.total ?? 0;
  }
  async recordLifecycleRefresh(editionId: number | undefined, output: Record<string, unknown>) {
    return this.dbWrite.transaction(async (tx) => {
      const [run] = await createJobRun(tx, {
        jobName: 'edition.lifecycle', status: 'completed', attempts: 1,
        input: { edition_id: editionId ?? null }, output, finishedAt: new Date(),
      });
      if (editionId) {
        const [last] = await tx.select({ version: domainEvents.version }).from(domainEvents)
          .where(and(eq(domainEvents.aggregateType, 'edition'), eq(domainEvents.aggregateId, String(editionId))))
          .orderBy(desc(domainEvents.version)).limit(1);
        await appendDomainEvent(tx, {
          aggregateType: 'edition',
          aggregateId: String(editionId),
          type: 'edition.lifecycle.refreshed',
          version: (last?.version ?? 0) + 1,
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
