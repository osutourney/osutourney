import { z } from 'zod';
import { idSchema } from './ids.js';

const jsonRecord = z.record(z.unknown());

/** Manual lifecycle for one division inside an edition. */
export const divisionStatusSchema = z.enum(['pending', 'running', 'completed']);
export const divisionAssignmentModeSchema = z.enum(['auto', 'manual', 'force']);
export const divisionPoolEntryTypeSchema = z.enum(['player', 'team']);
export const divisionWinnerSourceSchema = z.enum(['bracket', 'manual']);

export const divisionEligibilityRulesSchema = z.object({
  minRank: z.number().int().positive().nullable().optional(),
  maxRank: z.number().int().positive().nullable().optional(),
  minPerformance: z.number().nonnegative().nullable().optional(),
  maxPerformance: z.number().nonnegative().nullable().optional(),
  countries: z.array(z.string().length(2)).optional(),
  requireScreened: z.boolean().optional(),
  requireAccepted: z.boolean().optional(),
  /** Human-readable reason shown when a rule rejects an entry. */
  notes: z.string().max(500).nullable().optional(),
}).passthrough();

export const divisionPoolEntrySchema = z.object({
  type: divisionPoolEntryTypeSchema,
  id: idSchema,
  name: z.string(),
  rank: z.number().int().nullable().optional(),
  performance: z.number().nonnegative().nullable().optional(),
  country: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  division_id: idSchema.nullable().optional(),
  screened: z.boolean().default(false),
  accepted: z.boolean().default(false),
  teamId: idSchema.nullable().optional(),
  profile: jsonRecord.optional(),
});

export const divisionFitSchema = z.object({
  division_id: idSchema,
  division_name: z.string(),
  eligible: z.boolean(),
  score: z.number(),
  reasons: z.array(z.string()),
});

export const divisionRecommendationSchema = z.object({
  entry: divisionPoolEntrySchema,
  fits: z.array(divisionFitSchema),
  recommended_division_id: idSchema.nullable(),
});

export const divisionAssignmentPlanSchema = z.object({
  entry_type: divisionPoolEntryTypeSchema,
  entry_id: idSchema,
  division_id: idSchema.nullable(),
  mode: divisionAssignmentModeSchema,
  reasons: z.array(z.string()),
});

const booleanQuerySchema = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
]).default(true);

export const listDivisionPoolSchema = z.object({
  edition_id: idSchema,
  type: divisionPoolEntryTypeSchema.optional(),
  unassignedOnly: booleanQuerySchema,
});

export const previewDivisionAssignmentSchema = z.object({
  edition_id: idSchema,
  type: divisionPoolEntryTypeSchema.optional(),
});

export const assignDivisionSchema = z.object({
  edition_id: idSchema,
  targets: z.array(z.object({
    type: divisionPoolEntryTypeSchema,
    id: idSchema,
    division_id: idSchema.nullable(),
    /** Mandatory for manual/force assignments and nulling an assignment. */
    reason: z.string().min(1).max(1000).optional(),
  })).min(1),
  /** force bypasses eligibility and capacity checks but always requires a reason. */
  mode: divisionAssignmentModeSchema.default('manual'),
  dryRun: z.boolean().default(false),
}).superRefine((value, ctx) => {
  if (value.mode !== 'auto' && value.targets.some((target) => !target.reason?.trim())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'An explicit reason is required for manual and force assignments',
      path: ['targets'],
    });
  }
});

export const autoAssignDivisionsSchema = z.object({
  edition_id: idSchema,
  type: divisionPoolEntryTypeSchema.optional(),
  dryRun: z.boolean().default(false),
});

export const finalizeAssignmentSchema = z.object({
  edition_id: idSchema,
  /** Require every screened entry to have a division before moving to active. */
  requireComplete: z.boolean().default(true),
});

/**
 * Grandma-proof launch: from screening/assignment, assign leftovers to the
 * default (or only) division, move the edition to active, and optionally start
 * every pending division.
 */
export const beginCompetitionSchema = z.object({
  edition_id: idSchema,
  /** Start every pending division after going active (default true). */
  startDivisions: z.boolean().default(true),
  /**
   * When auto-assign cannot place someone (full capacity / no fit), force them
   * onto the default or sole division. Defaults to true for a single division.
   */
  forceLeftovers: z.boolean().optional(),
});

export const startDivisionSchema = z.object({
  edition_id: idSchema,
  division_id: idSchema,
});

export const completeDivisionSchema = z.object({
  edition_id: idSchema,
  division_id: idSchema,
  /** Optional manual winner; otherwise the bracket-final prefill is used. */
  winner_team_id: idSchema.nullable().optional(),
  reason: z.string().max(1000).optional(),
});

export const confirmDivisionWinnerSchema = z.object({
  edition_id: idSchema,
  division_id: idSchema,
  winner_team_id: idSchema,
  source: divisionWinnerSourceSchema.default('bracket'),
});

export type DivisionStatus = z.infer<typeof divisionStatusSchema>;
export type DivisionAssignmentMode = z.infer<typeof divisionAssignmentModeSchema>;
export type DivisionPoolEntryType = z.infer<typeof divisionPoolEntryTypeSchema>;
export type DivisionEligibilityRules = z.infer<typeof divisionEligibilityRulesSchema>;
export type DivisionPoolEntry = z.infer<typeof divisionPoolEntrySchema>;
export type DivisionFit = z.infer<typeof divisionFitSchema>;
export type DivisionRecommendation = z.infer<typeof divisionRecommendationSchema>;
export type DivisionAssignmentPlan = z.infer<typeof divisionAssignmentPlanSchema>;
export type AssignDivisionDto = z.infer<typeof assignDivisionSchema>;
export type AutoAssignDivisionsDto = z.infer<typeof autoAssignDivisionsSchema>;
export type FinalizeAssignmentDto = z.infer<typeof finalizeAssignmentSchema>;
export type BeginCompetitionDto = z.infer<typeof beginCompetitionSchema>;
export type StartDivisionDto = z.infer<typeof startDivisionSchema>;
export type CompleteDivisionDto = z.infer<typeof completeDivisionSchema>;
export type ConfirmDivisionWinnerDto = z.infer<typeof confirmDivisionWinnerSchema>;

/** One division (hidden, everyone in it) or several. Turning several off keeps one. */
export const setDivisionModeSchema = z.object({
  edition_id: idSchema,
  multiDivision: z.boolean(),
  keep_division_id: idSchema.optional(),
});
export type SetDivisionModeDto = z.infer<typeof setDivisionModeSchema>;
