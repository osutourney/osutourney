import { z } from 'zod';
import { groupStageConfigSchema } from './group-stage.js';
import { rosterRulesSchema } from './roster-rules.js';
import { idSchema, optionalDate } from './ids.js';

const jsonRecord = z.record(z.unknown());

/** Public entity id (numeric bigint PK). */
const publicIdRef = idSchema;

export const createTournamentSchema = z.object({
  /** Discord server the tournament works in; it can be linked later. */
  main_guild_id: z.string().min(1).max(32).nullable().optional(),
  name: z.string().min(1).max(128),
  shortName: z.string().min(1).max(32),
  description: z.string().nullable().optional(),
  logoUrl: z.string().url().nullable().optional(),
  rules: jsonRecord.default({}),
  settings: jsonRecord.default({}),
  active: z.boolean().default(true),
});
export const updateTournamentSchema = createTournamentSchema.partial();

/**
 * Read-only V1 compatibility for historical division settings. Promotions,
 * relegations and repechage are never evaluated or materialised.
 */
export const divisionLadderSchema = z.object({
  promoteCount: z.number().int().nonnegative().default(0),
  relegateCount: z.number().int().nonnegative().default(0),
  repechagePromoteCount: z.number().int().nonnegative().default(0),
  repechageRelegateCount: z.number().int().nonnegative().default(0),
  repechageMode: z.enum(['none', 'single', 'double']).default('none'),
});
/** Free-form division settings; the group setup is checked because it creates matches. */
const divisionSettingsSchema = jsonRecord.refine(
  (settings) => settings.groupStage == null || groupStageConfigSchema.safeParse(settings.groupStage).success,
  { message: 'Invalid group stage setup', path: ['groupStage'] },
);
export const createDivisionSchema = z.object({
  edition_id: publicIdRef,
  name: z.string().min(1).max(96),
  slug: z.string().min(1).max(64),
  /** Nest alias for short code (stored in settings.code). */
  code: z.string().min(1).max(32).optional(),
  description: z.string().nullable().optional(),
  color: z.string().max(16).nullable().optional(),
  level: z.number().int().positive().optional(),
  capacity: z.number().int().positive().optional(),
  parent_division_id: idSchema.nullable().optional(),
  eligibility_policy_id: idSchema.nullable().optional(),
  rules: jsonRecord.optional(),
  /** Optional division-level theme override stored under `settings.theme`. */
  theme: jsonRecord.optional(),
  ladder: divisionLadderSchema.optional(),
  isDefault: z.boolean().optional(),
  settings: divisionSettingsSchema.default({}),
  active: z.boolean().default(true),
});
export const updateDivisionSchema = createDivisionSchema.omit({ edition_id: true }).partial();
export const reorderDivisionsSchema = z.object({
  edition_id: publicIdRef,
  divisionIds: z.array(idSchema).min(1),
});
export const ensureDefaultDivisionSchema = z.object({
  edition_id: publicIdRef,
});

/** V1 lifecycle: draft → registration → screening → assignment → active → completed. */
export const editionStatusSchema = z.enum([
  'draft', 'registration', 'screening', 'assignment', 'active', 'completed', 'archived',
]);
export const editionGamemodeSchema = z.enum(['osu', 'taiko', 'fruits', 'mania']);
export const editionWinConditionSchema = z.enum(['score', 'accuracy', 'combo', 'score_v2']);
/**
 * Who forms teams for the edition.
 * Legacy values (`captain` / `open` → players, `assigned` / `host_managed` → staff)
 * are normalized on parse so old rows keep working.
 */
export function normalizeTeamFormationMode(value: unknown): 'players' | 'staff' {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'staff' || raw === 'assigned' || raw === 'host_managed') return 'staff';
  return 'players';
}
export const teamFormationModeSchema = z.preprocess(
  (value) => normalizeTeamFormationMode(value),
  z.enum(['players', 'staff']),
);
/** How team icons may be chosen (archived manager parity). */
export const teamIconPolicySchema = z.enum(['flag', 'custom', 'either']);
/** Agenda (multi-day) vs same-day live event — stored in settings.structure.pace. */
export const editionPaceSchema = z.enum(['scheduled', 'live']);
export const bracketTypeSchema = z.enum(['single', 'double']);
export const groupBypassSchema = z.object({
  enabled: z.boolean().default(false),
  seedFrom: z.number().int().positive().optional(),
  seedTo: z.number().int().positive().optional(),
  targetRoundCode: z.string().min(1).max(16).optional(),
}).partial({ enabled: true });
/**
 * Planner + pace flags under editions.settings.structure.
 * Phases/rounds remain SoT for sections; these flags drive UI helpers + lifecycle pace.
 */
export const editionStructureSettingsSchema = z.object({
  pace: editionPaceSchema.default('scheduled'),
  hasQualifiers: z.boolean().optional(),
  hasGroups: z.boolean().optional(),
  bracketType: bracketTypeSchema.optional(),
  /** How teams beyond the first bracket round capacity are handled. */
  leftoverMode: z.enum(['qualifiers', 'bracket_nodes']).optional(),
  groupBypass: groupBypassSchema.optional(),
  /** Recomputed phase/round sections (optional cache). */
  sections: z.array(z.record(z.unknown())).optional(),
}).passthrough();
export type EditionStructureSettings = z.infer<typeof editionStructureSettingsSchema>;

/** Typed extras commonly stored under editions.settings (not first-class columns). */
export const editionSettingsExtrasSchema = z.object({
  teamIconPolicy: teamIconPolicySchema.optional(),
  structure: editionStructureSettingsSchema.optional(),
  match_rules: z.record(z.unknown()).optional(),
  /** When true, captains/players may enable autoreferee on their own lobby. Staff always can. */
  playersCanEnableAutoreferee: z.boolean().default(false).optional(),
  /** ISO timestamp recorded once a host completes the guided Edition Setup Wizard. */
  setupCompletedAt: z.string().datetime().optional(),
}).passthrough();
export type EditionSettingsExtras = z.infer<typeof editionSettingsExtrasSchema>;

/** Only the roster rules are checked here: what is wrong in them would silently turn tiers off. */
const editionSettingsInput = jsonRecord.superRefine((settings, ctx) => {
  if (settings.rosterRules == null) return;
  const parsed = rosterRulesSchema.safeParse(settings.rosterRules);
  for (const issue of parsed.error?.issues ?? []) ctx.addIssue({ ...issue, path: ['rosterRules', ...issue.path] });
});

export const createEditionSchema = z.object({
  tournament_id: publicIdRef,
  /** Edition of the same tournament to take rules and look from; no players, dates or results. */
  copy_from_edition_id: publicIdRef.optional(),
  /** Omitted → server assigns max(index)+1 for the tournament. */
  index: z.number().int().nonnegative().optional(),
  name: z.string().min(1).max(128),
  /** Bancho lobby prefix override; default = tournament.shortName */
  shortName: z.string().min(1).max(32).optional(),
  status: editionStatusSchema.default('draft'),
  gamemode: editionGamemodeSchema.default('osu'),
  winCondition: editionWinConditionSchema.default('score'),
  teamSize: z.number().int().positive().default(4),
  teamRoster: z.number().int().positive().default(8),
  /** Fewest players of a team; `null` = the team on the field. */
  teamRosterMin: z.number().int().positive().nullable().optional(),
  teamFormationMode: teamFormationModeSchema.default('players'),
  minRank: z.number().int().positive().nullable().optional(),
  maxRank: z.number().int().positive().nullable().optional(),
  countries: z.array(z.string().length(2)).default([]),
  portal: jsonRecord.default({}),
  registrationOpensAt: optionalDate,
  registrationClosesAt: optionalDate,
  startsAt: optionalDate,
  endsAt: optionalDate,
  colors: jsonRecord.default({}),
  settings: editionSettingsInput.default({}),
});
export const updateEditionSchema = createEditionSchema.omit({ tournament_id: true, copy_from_edition_id: true }).partial();
/** Rules that may change with players registered, to count who they would leave out. */
export const editionRuleChangeSchema = updateEditionSchema.pick({
  teamRoster: true, teamRosterMin: true, minRank: true, maxRank: true, countries: true,
}).extend({
  maxPerformance: z.number().nonnegative().nullable().optional(),
  /** Count against this division's rules instead of the edition's. */
  division_id: idSchema.optional(),
});
export type EditionRuleChangeDto = z.infer<typeof editionRuleChangeSchema>;
export const updateEditionStatusSchema = z.object({ status: editionStatusSchema });

/** Saved site theme patch for an edition (`PATCH /dashboard/editions/:id/theme`). */
export const patchEditionThemeSchema = z.object({ theme: jsonRecord });
export const patchEditionStructureSchema = z.object({
  structure: editionStructureSettingsSchema.partial(),
});
export const patchEditionDiscordSetupSchema = z.object({ setup: jsonRecord });
/**
 * Type-only compatibility for the historical phase table. No V1 schema or API
 * route exposes phase creation/updates; these shapes only keep older packages
 * that still declare phase repository methods compiling.
 */
const legacyPhaseRecordSchema = z.object({
  edition_id: idSchema,
  index: z.number().int().nonnegative(),
  name: z.string().min(1).max(96),
  type: z.enum(['tryout', 'regular', 'playoffs']),
  status: z.string().max(32).default('pending'),
  startsAt: optionalDate,
  endsAt: optionalDate,
  settings: jsonRecord.default({}),
});

export type CreatePhaseDto = z.infer<typeof legacyPhaseRecordSchema>;
export type UpdatePhaseDto = Partial<Omit<CreatePhaseDto, 'edition_id'>>;

export type CreateTournamentDto = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentDto = z.infer<typeof updateTournamentSchema>;
export type DivisionLadderDto = z.infer<typeof divisionLadderSchema>;
export type CreateDivisionDto = z.infer<typeof createDivisionSchema>;
export type UpdateDivisionDto = z.infer<typeof updateDivisionSchema>;
export type CreateEditionDto = z.infer<typeof createEditionSchema>;
export type UpdateEditionDto = z.infer<typeof updateEditionSchema>;

export const eligibilityPolicyRulesSchema = z.object({
  minRank: z.number().int().positive().nullable().optional(),
  maxRank: z.number().int().positive().nullable().optional(),
  maxPerformance: z.number().nonnegative().nullable().optional(),
  onFail: z.enum(['mark_ineligible', 'demote', 'demote_division', 'reject', 'remove_from_league']).optional(),
  demoteLevels: z.number().int().positive().optional(),
}).passthrough();
export const createEligibilityPolicySchema = z.object({
  edition_id: idSchema,
  division_id: idSchema.nullable().optional(),
  name: z.string().min(1).max(128),
  rules: eligibilityPolicyRulesSchema.default({}),
  enabled: z.boolean().default(true),
});
export const updateEligibilityPolicySchema = createEligibilityPolicySchema.omit({ edition_id: true }).partial();
export const applyEligibilityToPlayerSchema = z.object({
  player_id: idSchema,
});
export const createCompositionTemplateSchema = z.object({
  edition_id: idSchema,
  division_id: idSchema.nullable().optional(),
  name: z.string().min(1).max(128),
  composition: jsonRecord.default({}),
  isDefault: z.boolean().default(false),
  visibility: z.enum(['private', 'edition', 'public']).optional(),
  owner_user_id: idSchema.optional(),
});
export const updateCompositionTemplateSchema = createCompositionTemplateSchema.omit({ edition_id: true }).partial();
export type CreateEligibilityPolicyDto = z.infer<typeof createEligibilityPolicySchema>;
export type UpdateEligibilityPolicyDto = z.infer<typeof updateEligibilityPolicySchema>;
export type ApplyEligibilityToPlayerDto = z.infer<typeof applyEligibilityToPlayerSchema>;
export type CreateCompositionTemplateDto = z.infer<typeof createCompositionTemplateSchema>;
export type UpdateCompositionTemplateDto = z.infer<typeof updateCompositionTemplateSchema>;