import {
  DEFAULT_MODULE_VISIBILITY,
  EDITION_MODULE_KEYS,
  type EditionModules,
} from '@osutourney/contracts/edition-modules';
import { readTournamentLanguage } from '@osutourney/contracts/tournament-language';
import { locales, type Locale } from "@osutourney/i18n"
import { withDefaultSlotColors } from "@osutourney/ui"
import { asRecord } from "@/lib/format-record"
import {
  normalizeScoreStops,
  type ScoreColorStopsByMetric,
} from "@/lib/score-visuals"
import { readEditionSettings as readStoredEditionSettings } from '@osutourney/contracts/stored-edition-settings';
import { readTournamentSettings as readStoredTournamentSettings } from '@osutourney/contracts/stored-tournament-settings';

/** Module visibility is configured per tournament and frozen per edition (model in contracts). */
export {
  DEFAULT_MODULE_VISIBILITY,
  EDITION_MODULE_KEYS,
  type EditionModuleKey,
} from '@osutourney/contracts/edition-modules';
export { readTournamentLanguage } from '@osutourney/contracts/tournament-language';
export type ModuleVisibility = EditionModules

export const DEFAULT_MAP_SLOTS = [
  "NM1", "NM2", "NM3", "HD1", "HD2", "HD3", "HR1", "HR2", "DT1", "DT2", "TB",
]

export function defaultQualifierSlots(slots: string[]): string[] {
  return slots.filter((slot) => !/^TB/.test(slot.toUpperCase())).slice(0, 5)
}

export type TournamentSettings = {
  language: Locale | null
  /** IANA timezone used for all tournament/edition clock display. */
  timezone: string
  modules: ModuleVisibility
  slotColors: Record<string, string>
}

/** Legacy schedule options restored from the old manager (dates are ISO strings). */
export type EditionScheduleOptions = {
  staffRegistrationStartsAt: string | null
  staffRegistrationEndsAt: string | null
  screeningStartsAt: string | null
  screeningEndsAt: string | null
  autoScreeningEnabled: boolean
  defaultRoundDurationDays: number
}

export type EditionSettings = {
  language: Locale | null
  /** Optional override; falls back to tournament.settings.timezone. */
  timezone: string | null
  scheduleOptions: EditionScheduleOptions
  modulesSnapshot: ModuleVisibility | null
  appearance: {
    accentColor: string
    slotColors: Record<string, string>
    scoreColorStops: ScoreColorStopsByMetric
  }
  defaultMapSlots: string[]
  qualifierMapSlots: string[]
  modsPalette: string[]
}

function readLocale(value: unknown): Locale | null {
  if (typeof value !== "string") return null
  return locales.find((locale) => locale === value) ?? null
}

function readModules(value: unknown): ModuleVisibility {
  const raw = asRecord(value) ?? {}
  const out = { ...DEFAULT_MODULE_VISIBILITY }
  for (const key of EDITION_MODULE_KEYS) {
    if (typeof raw[key] === "boolean") out[key] = raw[key] as boolean
  }
  return out
}

function readColorMap(value: unknown): Record<string, string> {
  const raw = asRecord(value) ?? {}
  const out: Record<string, string> = {}
  for (const [key, color] of Object.entries(raw)) {
    if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) {
      out[key.toUpperCase()] = color.toLowerCase()
    }
  }
  return out
}

function readStringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback]
  const list = value
    .filter((row): row is string => typeof row === "string" && row.trim().length > 0)
    .map((row) => row.trim())
  return list.length ? list : [...fallback]
}

function readTimezone(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function readDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString()
  if (typeof value !== "string" || !value.trim()) return null
  return value.trim()
}

function readScheduleOptions(raw: unknown): EditionScheduleOptions {
  const settings = readStoredEditionSettings(raw)
  const nested = asRecord(settings.scheduleOptions) ?? {}
  const legacy = asRecord(settings.legacy) ?? {}
  const pick = (...values: unknown[]): unknown =>
    values.find((value) => value !== undefined && value !== null && value !== "")
  const duration = Number(
    pick(
      nested.defaultRoundDurationDays,
      settings.defaultRoundDurationDays,
      settings.duration_days,
      nested.durationDays,
      legacy.durationDays,
    ) ?? 7,
  )
  return {
    staffRegistrationStartsAt: readDate(
      pick(
        nested.staffRegistrationStartsAt,
        settings.staffRegistrationStartsAt,
        settings.staff_registration_start,
        nested.staff_registration_start,
        legacy.staffRegistrationStart,
        legacy.staff_registration_start,
      ),
    ),
    staffRegistrationEndsAt: readDate(
      pick(
        nested.staffRegistrationEndsAt,
        settings.staffRegistrationEndsAt,
        settings.staff_registration_end,
        nested.staff_registration_end,
        legacy.staffRegistrationEnd,
        legacy.staff_registration_end,
      ),
    ),
    screeningStartsAt: readDate(
      pick(
        nested.screeningStartsAt,
        settings.screeningStartsAt,
        settings.screening_start,
        nested.screening_start,
        legacy.screeningStart,
        legacy.screening_start,
      ),
    ),
    screeningEndsAt: readDate(
      pick(
        nested.screeningEndsAt,
        settings.screeningEndsAt,
        settings.screening_end,
        nested.screening_end,
        legacy.screeningEnd,
        legacy.screening_end,
      ),
    ),
    autoScreeningEnabled:
      pick(
        nested.autoScreeningEnabled,
        settings.autoScreeningEnabled,
        settings.auto_screening_enabled,
        nested.auto_screening_enabled,
        legacy.autoScreeningEnabled,
        legacy.auto_screening_enabled,
      ) === true,
    defaultRoundDurationDays: Number.isFinite(duration) && duration > 0 ? duration : 7,
  }
}

export function readTournamentSettings(raw: unknown): TournamentSettings {
  const settings = readStoredTournamentSettings(raw)
  return {
    language: readTournamentLanguage(settings),
    timezone: readTimezone(settings.timezone) ?? "UTC",
    modules: readModules(settings.modules ?? asRecord(settings.portal)?.modules),
    slotColors: readColorMap(settings.slotColors ?? asRecord(settings.appearance)?.slotColors),
  }
}

export function readEditionSettings(raw: unknown): EditionSettings {
  const settings = readStoredEditionSettings(raw)
  const appearance = asRecord(settings.appearance) ?? {}
  const defaultMapSlots = readStringList(settings.defaultMapSlots, DEFAULT_MAP_SLOTS)
  return {
    language: readLocale(settings.language),
    timezone: readTimezone(settings.timezone),
    scheduleOptions: readScheduleOptions(settings),
    modulesSnapshot: settings.modulesSnapshot ? readModules(settings.modulesSnapshot) : null,
    appearance: {
      accentColor:
        typeof appearance.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(appearance.accentColor)
          ? appearance.accentColor.toLowerCase()
          : "#ff66aa",
      slotColors: readColorMap(appearance.slotColors),
      scoreColorStops: normalizeScoreStops(appearance.scoreColorStops),
    },
    defaultMapSlots,
    qualifierMapSlots: readStringList(
      settings.qualifierMapSlots,
      defaultQualifierSlots(defaultMapSlots),
    ),
    modsPalette: readStringList(settings.modsPalette, ["NM", "HD", "HR", "DT", "HT", "EZ", "FL", "FM"]),
  }
}

/** Effective module flags: the edition snapshot wins once one exists. */
export function effectiveModules(
  tournamentSettings: TournamentSettings,
  editionSettings: EditionSettings,
): ModuleVisibility {
  return editionSettings.modulesSnapshot ?? tournamentSettings.modules
}

export function isDraft(status: unknown): boolean {
  return status == null || status === "draft"
}

/** Freeze the current tournament flags the first time an edition leaves draft. */
export function snapshotModulesOnLeaveDraft(
  editionSettings: EditionSettings,
  tournamentSettings: TournamentSettings,
  status: unknown,
): EditionSettings {
  if (isDraft(status) || editionSettings.modulesSnapshot) return editionSettings
  return { ...editionSettings, modulesSnapshot: effectiveModules(tournamentSettings, editionSettings) }
}

/** Full slot color map (custom values over the shared defaults). */
export function resolveSlotColors(settings: EditionSettings): Record<string, string> {
  return withDefaultSlotColors(settings.appearance.slotColors)
}
