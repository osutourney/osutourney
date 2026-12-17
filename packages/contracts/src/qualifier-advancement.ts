/**
 * How many teams a qualifier advances, derived from the division structure
 * instead of a manual "Top N" input.
 *
 * - Groups enabled: `groupTeams` teams enter groups.
 * - Otherwise: the first bracket round capacity (Round of 32 → 32) enters the bracket.
 * - Seed bypass: the seeds in `groupBypass` skip the next stage and go straight
 *   to the bracket, so they are added on top.
 *
 * Examples: Quals + Round of 32 + bypass top 8 → 32 + 8 = 40.
 *           Groups of 80 + bypass top 8 → 80 + 8 = 88.
 */
import { capacityFromEnabledCodes, DEFAULT_ENABLED_ROUND_CODES, normalizeEnabledRoundCodes } from './round-templates.js';

export type GroupBypassLike = {
  enabled?: boolean | null;
  seedFrom?: number | null;
  seedTo?: number | null;
};

export type QualifierTopNInput = {
  /** Round codes enabled on the division (`division.settings.enabledRoundCodes`). */
  enabledCodes: readonly string[];
  /** Teams that enter groups (`division.settings.groupTeams`). */
  groupTeams?: number | null;
  /** Division capacity, used only when no bracket code is enabled. */
  capacity?: number | null;
  /** Edition structure `groupBypass` (`editions.settings.structure.groupBypass`). */
  groupBypass?: GroupBypassLike | null;
};

export type QualifierTopNBreakdown = {
  /** Teams the qualifier advances (what the standings use). */
  topN: number;
  /** Stage the qualifier feeds into. */
  nextStage: 'groups' | 'bracket';
  /** Teams entering `nextStage` from the qualifier. */
  nextStageTeams: number;
  /** Seeds that skip the next stage and enter the bracket directly. */
  bypassTeams: number;
  /** First bracket round capacity, when a bracket is enabled. */
  bracketCapacity: number | null;
};

function positiveInt(value: unknown): number | null {
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) return null;
  const int = Math.floor(num);
  return int >= 1 ? int : null;
}

/** Seeds in the bypass range (`seedTo - seedFrom + 1`), or 0 when bypass is off. */
export function groupBypassTeamCount(bypass: GroupBypassLike | null | undefined): number {
  if (!bypass?.enabled) return 0;
  const from = positiveInt(bypass.seedFrom) ?? 1;
  const to = Math.max(from, positiveInt(bypass.seedTo) ?? from);
  return to - from + 1;
}

/**
 * Computed advancement for one qualifier division.
 * Returns `null` when the structure cannot be sized yet (groups without `groupTeams`,
 * or no bracket and no capacity).
 */
export function computeQualifierTopN(input: QualifierTopNInput): QualifierTopNBreakdown | null {
  const normalized = normalizeEnabledRoundCodes([...input.enabledCodes]);
  const codes: readonly string[] = normalized.length > 0 ? normalized : DEFAULT_ENABLED_ROUND_CODES;
  const bypassTeams = groupBypassTeamCount(input.groupBypass);
  const bracketCapacity = capacityFromEnabledCodes(codes) ?? positiveInt(input.capacity);

  if (codes.includes('groups')) {
    const groupTeams = positiveInt(input.groupTeams);
    if (groupTeams == null) return null;
    return {
      topN: groupTeams + bypassTeams,
      nextStage: 'groups',
      nextStageTeams: groupTeams,
      bypassTeams,
      bracketCapacity,
    };
  }

  if (bracketCapacity == null || bracketCapacity < 2) return null;
  return {
    topN: bracketCapacity + bypassTeams,
    nextStage: 'bracket',
    nextStageTeams: bracketCapacity,
    bypassTeams,
    bracketCapacity,
  };
}
