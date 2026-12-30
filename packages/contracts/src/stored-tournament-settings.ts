/**
 * `tournaments.settings`: written by tournament, media and the dashboard, read by more.
 * This is the one list of its keys. A value with the wrong shape is ignored, not an error:
 * rows written by older versions must keep loading. Unknown keys pass through.
 *
 * A key is `unknown` when some reader accepts more than one shape: narrowing it here would
 * change what that reader sees.
 */
import { z } from 'zod';
import { asRecord, type JsonObject } from './json.js';

const field = <T extends z.ZodTypeAny>(schema: T) => schema.nullish().catch(undefined);
const record = field(z.record(z.unknown()));
const text = field(z.string());
const loose = field(z.unknown());

const shape = {
  language: loose,
  i18n: loose,
  timezone: loose,
  format: loose,
  modules: loose,
  colors: record,
  theme: record,
  appearance: record,
  slotColors: loose,
  background: loose,
  icon: text,
  cover: text,
  banner: text,
  favicon: text,
  iconLibrary: loose,
  /** Legacy hub document: only its theme and media library are still used. */
  portal: record,
};

export const tournamentSettingsSchema = z.object(shape).passthrough();

export type StoredTournamentSettings = z.infer<typeof tournamentSettingsSchema>;

type Keys = { [K in keyof typeof shape]?: z.infer<(typeof shape)[K]> };

/** What a writer may set: only the keys listed here. */
export type TournamentSettingsPatch = Omit<Keys, 'language' | 'timezone'> & {
  language?: string | null;
  timezone?: string | null;
};

export function readTournamentSettings(value: unknown): StoredTournamentSettings {
  const parsed = tournamentSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/**
 * The whole settings to save: what is stored, untouched (also what `readTournamentSettings` would
 * ignore), with the patch over it.
 */
export function patchedTournamentSettings(stored: unknown, patch: TournamentSettingsPatch): JsonObject {
  return { ...asRecord(stored), ...patch };
}
