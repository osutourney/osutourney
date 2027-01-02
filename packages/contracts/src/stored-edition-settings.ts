/**
 * `editions.settings`: written by edition, roster, tournament and the dashboard, read by more.
 * This is the one list of its keys. A value with the wrong shape is ignored, not an error:
 * rows written by older versions must keep loading. Unknown keys pass through.
 *
 * A key is `unknown` when some reader accepts more than one shape (aliases read with `??`,
 * numbers or text, its own schema): narrowing it here would change what that reader sees.
 */
import { z } from 'zod';
import { asRecord, type JsonObject } from './json.js';

const field = <T extends z.ZodTypeAny>(schema: T) => schema.nullish().catch(undefined);
const record = field(z.record(z.unknown()));
const text = field(z.string());
const flag = field(z.boolean());
const loose = field(z.unknown());

const shape = {
  // Server-owned (see SERVER_OWNED_EDITION_SETTINGS).
  irc: record,
  discordSetup: record,
  branding: record,
  brandingTheme: record,
  brandingSnapshotAt: text,
  /** Colors frozen with the branding snapshot. */
  colors: record,

  structure: record,
  /** `matchRules` is the older name. */
  match_rules: loose,
  matchRules: loose,
  rosterRules: loose,
  fmRules: loose,
  eligibility: record,
  modules: record,
  modulesSnapshot: loose,
  appearance: record,
  slotColors: loose,
  defaultMapSlots: loose,
  qualifierMapSlots: loose,
  modsPalette: loose,
  teamIconPolicy: loose,
  setupCompletedAt: text,
  playersCanEnableAutoreferee: flag,
  language: loose,
  i18n: loose,
  timezone: loose,
  format: loose,

  scheduleOptions: record,
  // Older places of the schedule options.
  legacy: record,
  defaultRoundDurationDays: loose,
  duration_days: loose,
  staffRegistrationStartsAt: loose,
  staff_registration_start: loose,
  staffRegistrationEndsAt: loose,
  staff_registration_end: loose,
  screeningStartsAt: loose,
  screening_start: loose,
  screeningEndsAt: loose,
  screening_end: loose,
  autoScreeningEnabled: loose,
  auto_screening_enabled: loose,

  notify_messages: record,
  screening_results_sent_at: text,
  screeningResultsSentAt: text,
  screening_results_message_id: text,
  /** Read with `readMessageTemplates`. */
  messageTemplates: z.unknown(),
  appeals_open: flag,

  // Older keys of the referee sheet and the auto scheduler.
  timers: loose,
  playersPerSide: loose,
  players_per_side: loose,
  teamSize: loose,
  team_size: loose,
  win_condition: loose,
  shortName: loose,
  short_name: loose,
  tournament_short: loose,
  tournamentShort: loose,
  portal_theme: loose,
  settings: loose,
};

export const editionSettingsSchema = z.object(shape).passthrough();

export type StoredEditionSettings = z.infer<typeof editionSettingsSchema>;

type Keys = { [K in keyof typeof shape]?: z.infer<(typeof shape)[K]> };

/** What a writer may set: only the keys listed here. */
export type EditionSettingsPatch = Omit<Keys, 'match_rules' | 'timezone' | 'teamIconPolicy'> & {
  match_rules?: JsonObject;
  timezone?: string | null;
  teamIconPolicy?: string;
};

export function readEditionSettings(value: unknown): StoredEditionSettings {
  const parsed = editionSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/**
 * The whole settings to save: what is stored, untouched (also what `readEditionSettings` would
 * ignore), with the patch over it.
 */
export function patchedEditionSettings(stored: unknown, patch: EditionSettingsPatch): JsonObject {
  return { ...asRecord(stored), ...patch };
}
