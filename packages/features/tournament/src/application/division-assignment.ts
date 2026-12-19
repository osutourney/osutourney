import type { AuditWriter } from '@osutourney/audit';
import { PendingAppealsError } from '@osutourney/domain-kit';
import type {
  AssignDivisionDto,
  AutoAssignDivisionsDto,
  BeginCompetitionDto,
  CompleteDivisionDto,
  ConfirmDivisionWinnerDto,
  DivisionAssignmentPlan,
  DivisionPoolEntry,
  DivisionPoolEntryType,
  FinalizeAssignmentDto,
  StartDivisionDto,
} from '@osutourney/contracts';
import {
  buildAutoAssignmentPlans,
  buildManualAssignmentPlans,
  detectBracketWinner,
  DivisionResolver,
  normalizeDivisionStatus,
  validateDivisionLifecycleTransition,
  type BracketMatchRecord,
  type BracketNodeRecord,
  type BracketWinnerRecord,
  type DivisionRecord,
} from '../domain/division-assignment.js';
import { DomainError } from '@osutourney/domain-kit';

export type DivisionEdition = { id: number; status: string; eligibilityDefaults?: unknown };

export interface DivisionAssignmentRepository {
  getEdition(editionId: number): Promise<DivisionEdition | undefined>;
  listDivisions(editionId: number): Promise<DivisionRecord[]>;
  listPool(
    editionId: number,
    type?: DivisionPoolEntryType,
    unassignedOnly?: boolean,
  ): Promise<DivisionPoolEntry[]>;
  countAssigned(divisionId: number, type?: DivisionPoolEntryType): Promise<number>;
  allDivisionsCompleted(editionId: number): Promise<boolean>;
  assign(params: {
    type: DivisionPoolEntryType;
    entryId: number;
    plan: DivisionAssignmentPlan;
    actorId?: string;
  }): Promise<void>;
  listBracketData(divisionId: number): Promise<{
    brackets: BracketWinnerRecord[];
    nodes: BracketNodeRecord[];
    matches: BracketMatchRecord[];
  }>;
  setDivisionStatus(divisionId: number, status: 'running' | 'completed', at: Date): Promise<void>;
  setWinnerPrefill(divisionId: number, winnerTeamId: number, source: 'bracket' | 'manual'): Promise<void>;
  confirmWinner(divisionId: number, winnerTeamId: number, actorId: string | undefined, at: Date): Promise<void>;
  setEditionStatus(editionId: number, status: string): Promise<void>;
  countPendingScreeningAppeals(editionId: number): Promise<number>;
}

function assertEdition(repo: DivisionAssignmentRepository, editionId: number) {
  return repo.getEdition(editionId).then((edition) => {
    if (!edition) throw DomainError.notFound('Edition not found');
    return edition;
  });
}

function assertAssignmentStage(edition: DivisionEdition): void {
  if (edition.status !== 'assignment') {
    throw DomainError.conflict('Division assignment is only available during the assignment stage');
  }
}

async function resolverFor(repo: DivisionAssignmentRepository, editionId: number) {
  const [divisions, edition] = await Promise.all([
    repo.listDivisions(editionId),
    repo.getEdition(editionId),
  ]);
  return {
    divisions,
    resolver: new DivisionResolver(divisions, edition?.eligibilityDefaults ?? {}),
  };
}

export function listDivisionPool(
  repo: DivisionAssignmentRepository,
  editionId: number,
  type?: DivisionPoolEntryType,
  unassignedOnly = true,
) {
  return repo.listPool(editionId, type, unassignedOnly);
}

export async function previewDivisionAssignment(
  repo: DivisionAssignmentRepository,
  editionId: number,
  type?: DivisionPoolEntryType,
) {
  await assertEdition(repo, editionId);
  const { resolver } = await resolverFor(repo, editionId);
  return resolver.preview(await repo.listPool(editionId, type, false));
}

async function applyPlans(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  editionId: number,
  plans: DivisionAssignmentPlan[],
  dryRun: boolean,
  actor_id?: string,
) {
  if (dryRun) return { applied: 0, plans };
  for (const plan of plans) {
    await repo.assign({
      type: plan.entry_type,
      entryId: plan.entry_id,
      plan,
      actorId: actor_id,
    });
    await audit({
      actor_id,
      action: plan.mode === 'force' ? 'division.assign.force' : `division.assign.${plan.mode}`,
      entityType: plan.entry_type === 'team' ? 'team' : 'player',
      entityId: String(plan.entry_id),
      after: { edition_id: editionId, ...plan },
    });
  }
  return { applied: plans.length, plans };
}

export async function autoAssignDivisions(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: AutoAssignDivisionsDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  assertAssignmentStage(edition);
  const { divisions, resolver } = await resolverFor(repo, input.edition_id);
  const entries = (await repo.listPool(input.edition_id, input.type, true))
    .filter((entry) => entry.screened || entry.accepted);
  const counts = new Map<number, number>();
  await Promise.all(divisions.map(async (division) => {
    counts.set(division.id, await repo.countAssigned(division.id));
  }));
  const plans = buildAutoAssignmentPlans(resolver.preview(entries), divisions, counts);
  return applyPlans(repo, audit, input.edition_id, plans, input.dryRun, actor_id);
}

export async function assignDivisions(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: AssignDivisionDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  assertAssignmentStage(edition);
  const { divisions } = await resolverFor(repo, input.edition_id);
  const plans = buildManualAssignmentPlans(input.targets, divisions, input.mode);
  return applyPlans(repo, audit, input.edition_id, plans, input.dryRun, actor_id);
}

export async function finalizeAssignment(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: FinalizeAssignmentDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  assertAssignmentStage(edition);
  const pendingAppeals = await repo.countPendingScreeningAppeals(input.edition_id);
  if (pendingAppeals > 0) throw new PendingAppealsError(pendingAppeals);
  const unassigned = (await repo.listPool(input.edition_id, undefined, true))
    .filter((entry) => entry.accepted);
  if (input.requireComplete && unassigned.length > 0) {
    throw DomainError.conflict(`${unassigned.length} screened registrations still need a division`);
  }
  await repo.setEditionStatus(input.edition_id, 'active');
  await audit({
    actor_id,
    action: 'edition.assignment.finalize',
    entityType: 'edition',
    entityId: String(input.edition_id),
    after: { status: 'active', unassigned: unassigned.length },
  });
  return { status: 'active', unassigned: unassigned.length };
}

function defaultDivisionOf(divisions: DivisionRecord[]): DivisionRecord | undefined {
  return divisions.find((division) => division.active !== false && division.settings?.isDefault === true)
    ?? (divisions.length === 1 ? divisions[0] : undefined);
}

/**
 * One-click launch for hosts: assign leftovers, go active, optionally start
 * divisions. Intended for single-division editions so screening does not strand
 * the host in jargon (assignment / finalize).
 */
export async function beginCompetition(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: BeginCompetitionDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  if (edition.status !== 'screening' && edition.status !== 'assignment') {
    throw DomainError.conflict('Start tournament is only available during screening or assignment');
  }

  const pendingAppeals = await repo.countPendingScreeningAppeals(input.edition_id);
  if (pendingAppeals > 0) throw new PendingAppealsError(pendingAppeals);

  const { divisions, resolver } = await resolverFor(repo, input.edition_id);
  if (divisions.length === 0) {
    throw DomainError.conflict('Create a division before starting the tournament');
  }

  const singleDivision = divisions.length === 1;
  const forceLeftovers = input.forceLeftovers ?? singleDivision;
  const fallback = defaultDivisionOf(divisions);
  if (forceLeftovers && !fallback) {
    throw DomainError.conflict('Mark a default division (or keep only one) before starting the tournament');
  }

  const entries = (await repo.listPool(input.edition_id, undefined, true))
    .filter((entry) => entry.screened || entry.accepted);
  const counts = new Map<number, number>();
  await Promise.all(divisions.map(async (division) => {
    counts.set(division.id, await repo.countAssigned(division.id));
  }));
  const autoPlans = buildAutoAssignmentPlans(resolver.preview(entries), divisions, counts);
  await applyPlans(repo, audit, input.edition_id, autoPlans, false, actor_id);

  const remaining = (await repo.listPool(input.edition_id, undefined, true))
    .filter((entry) => entry.accepted);
  let forced = 0;
  if (remaining.length > 0) {
    if (!forceLeftovers || !fallback) {
      throw DomainError.conflict(`${remaining.length} registrations still need a division`);
    }
    const forcePlans: DivisionAssignmentPlan[] = remaining.map((entry) => ({
      entry_type: entry.type,
      entry_id: entry.id,
      division_id: fallback.id,
      mode: 'force',
      reasons: ['Launch: place leftover registrations in the default division'],
    }));
    await applyPlans(repo, audit, input.edition_id, forcePlans, false, actor_id);
    forced = forcePlans.length;
  }

  await repo.setEditionStatus(input.edition_id, 'active');

  const started: number[] = [];
  if (input.startDivisions !== false) {
    const at = new Date();
    for (const division of divisions) {
      const status = normalizeDivisionStatus(division.status);
      if (status !== 'pending') continue;
      await repo.setDivisionStatus(division.id, 'running', at);
      started.push(division.id);
      await audit({
        actor_id,
        action: 'division.start',
        entityType: 'division',
        entityId: String(division.id),
        after: { status: 'running', startedAt: at, via: 'beginCompetition' },
      });
    }
  }

  const result = {
    status: 'active' as const,
    assigned: autoPlans.length + forced,
    forced,
    started,
    singleDivision,
  };
  await audit({
    actor_id,
    action: 'edition.competition.begin',
    entityType: 'edition',
    entityId: String(input.edition_id),
    after: result,
  });
  return result;
}

export async function startDivision(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: StartDivisionDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  if (edition.status !== 'active') throw DomainError.conflict('Edition must be active before a division can start');
  const [division] = (await repo.listDivisions(input.edition_id))
    .filter((candidate) => candidate.id === input.division_id);
  if (!division) throw DomainError.notFound('Division not found in this edition');
  validateDivisionLifecycleTransition(division.status, 'running');
  const at = new Date();
  await repo.setDivisionStatus(input.division_id, 'running', at);
  await audit({
    actor_id,
    action: 'division.start',
    entityType: 'division',
    entityId: String(input.division_id),
    after: { status: 'running', startedAt: at },
  });
  return { id: input.division_id, status: 'running', startedAt: at };
}

export async function completeDivision(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: CompleteDivisionDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  if (edition.status !== 'active') throw DomainError.conflict('Edition must be active');
  const [division] = (await repo.listDivisions(input.edition_id))
    .filter((candidate) => candidate.id === input.division_id);
  if (!division) throw DomainError.notFound('Division not found in this edition');
  validateDivisionLifecycleTransition(division.status, 'completed');
  const bracketData = await repo.listBracketData(input.division_id);
  const autoWinner = detectBracketWinner(
    input.division_id,
    bracketData.brackets,
    bracketData.nodes,
    bracketData.matches,
  );
  const winner = input.winner_team_id ?? autoWinner?.winner_team_id;
  if (!winner) throw DomainError.invalid('No bracket winner found; supply winner_team_id to finish the division');
  await repo.setWinnerPrefill(input.division_id, winner, input.winner_team_id ? 'manual' : 'bracket');
  const at = new Date();
  await repo.setDivisionStatus(input.division_id, 'completed', at);
  await audit({
    actor_id,
    action: 'division.complete',
    entityType: 'division',
    entityId: String(input.division_id),
    after: { status: 'completed', completedAt: at, winner_team_id: winner },
  });
  const editionCompleted = await repo.allDivisionsCompleted(input.edition_id);
  if (editionCompleted) {
    await repo.setEditionStatus(input.edition_id, 'completed');
    await audit({
      actor_id,
      action: 'edition.complete',
      entityType: 'edition',
      entityId: String(input.edition_id),
      after: { status: 'completed', reason: 'all divisions completed' },
    });
  }
  return {
    id: input.division_id,
    status: 'completed',
    winner_team_id: winner,
    confirmed: false,
    edition_status: editionCompleted ? 'completed' : 'active',
  };
}

export async function confirmDivisionWinner(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  input: ConfirmDivisionWinnerDto,
  actor_id?: string,
) {
  const edition = await assertEdition(repo, input.edition_id);
  if (edition.status !== 'active' && edition.status !== 'completed') {
    throw DomainError.conflict('Winner can only be confirmed after the division completes');
  }
  const [division] = (await repo.listDivisions(input.edition_id))
    .filter((candidate) => candidate.id === input.division_id);
  if (!division) throw DomainError.notFound('Division not found in this edition');
  if (normalizeDivisionStatus(division.status) !== 'completed') {
    throw DomainError.conflict('Division must be completed before confirming a winner');
  }
  const at = new Date();
  await repo.confirmWinner(input.division_id, input.winner_team_id, actor_id, at);
  await audit({
    actor_id,
    action: 'division.winner.confirm',
    entityType: 'division',
    entityId: String(input.division_id),
    after: { winner_team_id: input.winner_team_id, source: input.source, confirmedAt: at },
  });
  return { id: input.division_id, winner_team_id: input.winner_team_id, source: input.source, confirmedAt: at };
}
