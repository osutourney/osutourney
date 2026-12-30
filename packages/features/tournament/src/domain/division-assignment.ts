import {
  divisionEligibilityRulesSchema,
  type DivisionAssignmentMode,
  type DivisionAssignmentPlan,
  type DivisionEligibilityRules,
  type DivisionFit,
  type DivisionPoolEntry,
  type DivisionPoolEntryType,
  type DivisionRecommendation,
  type DivisionStatus,
} from '@osutourney/contracts/divisions';
import { isGroupBracket } from '@osutourney/rules/group-stage';
import { DomainError } from '@osutourney/domain-kit';

export type DivisionRecord = {
  id: number;
  edition_id: number;
  name: string;
  slug: string;
  capacity?: number | null;
  status?: string | null;
  eligibility_rules?: unknown;
  settings?: Record<string, unknown> | null;
  active?: boolean | null;
};

export type EligibilityPolicyRecord = {
  id: number;
  division_id: number | null;
  rules: unknown;
  enabled?: boolean | null;
};

export type AssignmentTarget = {
  type: DivisionPoolEntryType;
  id: number;
  division_id: number | null;
  reason?: string | null;
};

const STATUS_TRANSITIONS: Record<DivisionStatus, DivisionStatus[]> = {
  pending: ['running'],
  running: ['completed'],
  completed: [],
};

export function normalizeDivisionStatus(value: unknown): DivisionStatus {
  return value === 'running' || value === 'completed' ? value : 'pending';
}

export function validateDivisionLifecycleTransition(from: unknown, to: DivisionStatus): void {
  const current = normalizeDivisionStatus(from);
  if (current === to) return;
  if (!STATUS_TRANSITIONS[current].includes(to)) {
    throw DomainError.conflict(`Invalid division status transition: ${current} -> ${to}`);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** PP saved for a player or team; without it there is none (a rank is not PP). */
export function storedPp(source: unknown): number | null {
  const stored = isObject(source) ? source.pp ?? source.performance ?? source.performancePoints : undefined;
  const value = typeof stored === 'string' && stored.trim() ? Number(stored) : stored;
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function parseRules(value: unknown): DivisionEligibilityRules {
  const source = isObject(value) ? value : {};
  return divisionEligibilityRulesSchema.parse(source);
}

function mergeRules(...sources: unknown[]): DivisionEligibilityRules {
  return parseRules(Object.assign({}, ...sources.map((source) => (isObject(source) ? source : {}))));
}

/**
 * Shared edition defaults plus the division's own eligibility_rules.
 * Named eligibility policies are deprecated; assignment ignores that table.
 */
export function rulesForDivision(
  division: DivisionRecord,
  editionDefaults: unknown = {},
): DivisionEligibilityRules {
  return mergeRules(
    editionDefaults,
    division.eligibility_rules,
    isObject(division.settings) ? division.settings.rules : undefined,
  );
}

function rankOf(entry: DivisionPoolEntry): number | null {
  return entry.rank ?? null;
}

export function evaluateDivisionFit(
  entry: DivisionPoolEntry,
  division: DivisionRecord,
  rules: DivisionEligibilityRules,
): DivisionFit {
  const reasons: string[] = [];
  let eligible = true;
  let score = 60;

  const rank = rankOf(entry);
  if (rules.minRank != null || rules.maxRank != null) {
    if (rank == null) {
      eligible = false;
      reasons.push('rank is required for this division');
    } else {
      const min = rules.minRank ?? 1;
      const max = rules.maxRank ?? Number.MAX_SAFE_INTEGER;
      if (rank < min || rank > max) {
        eligible = false;
        reasons.push(`rank ${rank} is outside ${min}–${max}`);
      } else {
        const span = Math.max(1, max - min);
        const distance = Math.abs(rank - (min + span / 2)) / (span / 2);
        score += Math.round(Math.max(0, 40 - distance * 40));
        reasons.push(`rank ${rank} fits ${min}–${max}`);
      }
    }
  }

  const performance = entry.performance ?? null;
  if (rules.minPerformance != null || rules.maxPerformance != null) {
    if (performance == null) {
      eligible = false;
      reasons.push('performance is required for this division');
    } else {
      const min = rules.minPerformance ?? 0;
      const max = rules.maxPerformance ?? Number.MAX_SAFE_INTEGER;
      if (performance < min || performance > max) {
        eligible = false;
        reasons.push(`performance ${performance} is outside ${min}–${max}`);
      } else {
        score += 10;
        reasons.push(`performance ${performance} fits`);
      }
    }
  }

  if (rules.countries?.length) {
    if (!entry.country || !rules.countries.includes(entry.country.toUpperCase())) {
      eligible = false;
      reasons.push(`country must be one of ${rules.countries.join(', ')}`);
    } else {
      score += 5;
    }
  }

  if (rules.requireScreened && !entry.screened) {
    eligible = false;
    reasons.push('screening is incomplete');
  }
  if (rules.requireAccepted && !entry.accepted) {
    eligible = false;
    reasons.push('screening was not accepted');
  }
  if (rules.notes && eligible) reasons.push(rules.notes);

  return {
    division_id: division.id,
    division_name: division.name,
    eligible,
    score,
    reasons,
  };
}

/**
 * Ranking engine for division fit. It never assigns by itself: hosts can override
 * any recommendation, and force assignments always require a written reason.
 */
export class DivisionResolver {
  constructor(
    private readonly divisions: DivisionRecord[],
    private readonly editionDefaults: unknown = {},
  ) {}

  recommend(entry: DivisionPoolEntry): DivisionRecommendation {
    const fits = this.divisions
      .filter((division) => division.active !== false)
      .map((division) => evaluateDivisionFit(entry, division, rulesForDivision(division, this.editionDefaults)))
      .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score || a.division_id - b.division_id);

    const defaultDivision = this.divisions.find(
      (division) => division.active !== false && division.settings?.isDefault === true,
    );
    const recommended = fits.find((fit) => fit.eligible)?.division_id
      ?? defaultDivision?.id
      ?? null;

    return { entry, fits, recommended_division_id: recommended };
  }

  preview(entries: DivisionPoolEntry[]): DivisionRecommendation[] {
    return entries.map((entry) => this.recommend(entry));
  }
}

export function requireAssignmentReason(mode: DivisionAssignmentMode, reason: string | null | undefined): string {
  if (mode === 'auto') return reason?.trim() || 'Automatic division recommendation';
  const trimmed = reason?.trim();
  if (!trimmed) throw DomainError.invalid('An explicit reason is required for manual and force assignments');
  return trimmed;
}

function assertDivisionInEdition(divisionId: number | null, divisions: DivisionRecord[]): DivisionRecord | undefined {
  if (divisionId == null) return undefined;
  const division = divisions.find((candidate) => candidate.id === divisionId);
  if (!division) throw DomainError.notFound(`Division ${divisionId} not found in this edition`);
  return division;
}

/**
 * Builds automatic plans. Capacity only applies to auto mode; manual moves are
 * allowed to exceed it when the host supplies a reason.
 */
export function buildAutoAssignmentPlans(
  recommendations: DivisionRecommendation[],
  divisions: DivisionRecord[],
  existingCounts: Map<number, number> = new Map(),
  /** What the capacity of a division counts: teams, or players when the edition has no teams. */
  capacityType?: DivisionPoolEntryType,
): DivisionAssignmentPlan[] {
  const plans: DivisionAssignmentPlan[] = [];
  const used = new Map(existingCounts);
  const capacityOf = (divisionId: number) =>
    divisions.find((division) => division.id === divisionId)?.capacity ?? null;

  for (const recommendation of recommendations) {
    const takesSpot = capacityType == null || recommendation.entry.type === capacityType;
    const take = (divisionId: number) => {
      if (takesSpot) used.set(divisionId, (used.get(divisionId) ?? 0) + 1);
    };
    if (recommendation.entry.division_id != null) continue;
    const chosen = recommendation.recommended_division_id;
    const division = assertDivisionInEdition(chosen, divisions);
    if (!division) continue;
    const capacity = division.capacity ?? null;
    const current = used.get(division.id) ?? 0;
    if (takesSpot && capacity != null && current >= capacity) {
      const fallback = recommendation.fits.find(
        (fit) => fit.eligible
          && fit.division_id !== division.id
          && (() => {
            const fallbackCapacity = capacityOf(fit.division_id);
            return fallbackCapacity == null || (used.get(fit.division_id) ?? 0) < fallbackCapacity;
          })(),
      );
      if (!fallback) continue;
      plans.push({
        entry_type: recommendation.entry.type,
        entry_id: recommendation.entry.id,
        division_id: fallback.division_id,
        mode: 'auto',
        reasons: [...fallback.reasons, 'preferred division is full'],
      });
      take(fallback.division_id);
      continue;
    }
    const fit = recommendation.fits.find((candidate) => candidate.division_id === division.id);
    plans.push({
      entry_type: recommendation.entry.type,
      entry_id: recommendation.entry.id,
      division_id: division.id,
      mode: 'auto',
      reasons: fit?.reasons.length ? fit.reasons : ['default division'],
    });
    take(division.id);
  }
  return plans;
}

export function buildManualAssignmentPlans(
  targets: AssignmentTarget[],
  divisions: DivisionRecord[],
  mode: DivisionAssignmentMode,
): DivisionAssignmentPlan[] {
  if (mode === 'auto') throw DomainError.invalid('auto mode has no manual targets');
  return targets.map((target) => {
    const division = assertDivisionInEdition(target.division_id, divisions);
    if (target.division_id != null && !division) {
      throw DomainError.notFound(`Division ${target.division_id} not found in this edition`);
    }
    const reason = requireAssignmentReason(mode, target.reason);
    return {
      entry_type: target.type,
      entry_id: target.id,
      division_id: target.division_id,
      mode,
      reasons: [reason],
    };
  });
}

export type BracketWinnerRecord = {
  id: number;
  name?: string;
  type?: string;
  division_id: number | null;
  state?: Record<string, unknown> | null;
};
export type BracketNodeRecord = {
  id: number;
  bracket_id: number;
  next_node_id?: number | null;
  loser_next_node_id?: number | null;
  state?: Record<string, unknown> | null;
};
export type BracketMatchRecord = {
  id: number;
  bracket_node_id: number | null;
  winner_team_id: number | null;
};

/** Prefills a winner from the last bracket node; the host must still confirm it. */
export function detectBracketWinner(
  divisionId: number,
  brackets: BracketWinnerRecord[],
  nodes: BracketNodeRecord[],
  matches: BracketMatchRecord[],
): { winner_team_id: number; bracket_id: number; node_id: number } | null {
  const divisionBrackets = brackets
    // Winning a group match is not winning the division.
    .filter((bracket) => bracket.division_id === divisionId && !isGroupBracket(bracket))
    .sort((a, b) => b.id - a.id);
  for (const bracket of divisionBrackets) {
    const bracketNodes = nodes.filter((node) => node.bracket_id === bracket.id);
    const finals = bracketNodes.filter(
      (node) => node.next_node_id == null && node.loser_next_node_id == null,
    );
    for (const node of finals) {
      const fromState = node.state?.winner_team_id;
      if (typeof fromState === 'number') {
        return { winner_team_id: fromState, bracket_id: bracket.id, node_id: node.id };
      }
      const matchWinner = matches.find(
        (match) => match.bracket_node_id === node.id && match.winner_team_id != null,
      );
      if (matchWinner?.winner_team_id != null) {
        return { winner_team_id: matchWinner.winner_team_id, bracket_id: bracket.id, node_id: node.id };
      }
    }
  }
  return null;
}
