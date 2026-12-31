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
} from '@osutourney/contracts/divisions';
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
  /** Whether the team plays in this division of the edition. */
  isDivisionTeam(editionId: number, divisionId: number, teamId: number): Promise<boolean>;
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

/**
 * Registrations that need a division: teams with a reviewed member, and accepted players without a
 * team. A player with a team plays wherever the team does (`repo.assign` moves them together).
 */
function needsDivision(entry: DivisionPoolEntry): boolean {
  if (entry.type === 'team') return entry.accepted || entry.screened;
  return entry.accepted && entry.teamId == null;
}

const listPending = async (repo: DivisionAssignmentRepository, editionId: number, type?: DivisionPoolEntryType) =>
  (await repo.listPool(editionId, type, true)).filter(needsDivision);

async function planPending(repo: DivisionAssignmentRepository, editionId: number, type?: DivisionPoolEntryType) {
  const [{ divisions, resolver }, entries, teams] = await Promise.all([
    resolverFor(repo, editionId),
    listPending(repo, editionId, type),
    repo.listPool(editionId, 'team', false),
  ]);
  const capacityType = teams.some((entry) => entry.type === 'team') ? 'team' : 'player';
  const counts = new Map<number, number>();
  await Promise.all(divisions.map(async (division) => {
    counts.set(division.id, await repo.countAssigned(division.id, capacityType));
  }));
  return { divisions, plans: buildAutoAssignmentPlans(resolver.preview(entries), divisions, counts, capacityType) };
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
  const { plans } = await planPending(repo, input.edition_id, input.type);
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
  // The role was checked on this edition: a team or player of another one is not moved.
  const pool = await repo.listPool(input.edition_id, undefined, false);
  const inEdition = new Set(pool.map((entry) => `${entry.type}:${entry.id}`));
  if (input.targets.some((target) => !inEdition.has(`${target.type}:${target.id}`))) {
    throw DomainError.invalid('Every target must belong to this edition');
  }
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
  const unassigned = await listPending(repo, input.edition_id);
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
 * With one division there is nothing to choose: whoever is accepted goes into it, whatever the
 * stage and the capacity. Which editions work that way is the caller's to say.
 */
export async function assignToSingleDivision(
  repo: DivisionAssignmentRepository,
  audit: AuditWriter,
  editionId: number,
  actor_id?: string,
) {
  const divisions = await repo.listDivisions(editionId);
  const [only] = divisions;
  if (!only || divisions.length > 1) return { applied: 0 };
  const plans: DivisionAssignmentPlan[] = (await listPending(repo, editionId)).map((entry) => ({
    entry_type: entry.type,
    entry_id: entry.id,
    division_id: only.id,
    mode: 'auto',
    reasons: ['The edition has a single division'],
  }));
  const { applied } = await applyPlans(repo, audit, editionId, plans, false, actor_id);
  return { applied };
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

  const { divisions, plans: autoPlans } = await planPending(repo, input.edition_id);
  if (divisions.length === 0) {
    throw DomainError.conflict('Create a division before starting the tournament');
  }

  const singleDivision = divisions.length === 1;
  const forceLeftovers = input.forceLeftovers ?? singleDivision;
  const fallback = defaultDivisionOf(divisions);
  if (forceLeftovers && !fallback) {
    throw DomainError.conflict('Mark a default division (or keep only one) before starting the tournament');
  }

  await applyPlans(repo, audit, input.edition_id, autoPlans, false, actor_id);

  const remaining = await listPending(repo, input.edition_id);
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

async function assertDivisionWinner(
  repo: DivisionAssignmentRepository, editionId: number, divisionId: number, teamId: number,
) {
  if (!await repo.isDivisionTeam(editionId, divisionId, teamId)) {
    throw DomainError.invalid('The winner must be a team of this division');
  }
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
  if (input.winner_team_id) await assertDivisionWinner(repo, input.edition_id, input.division_id, winner);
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
  await assertDivisionWinner(repo, input.edition_id, input.division_id, input.winner_team_id);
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
