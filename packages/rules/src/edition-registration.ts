import { normalizeTeamFormationMode } from '@osutourney/contracts/dashboard';
import { readEditionSettings } from '@osutourney/contracts/stored-edition-settings';

type Edition = Record<string, unknown> | null | undefined

function pick(edition: Edition, camel: string, snake: string): string | null {
  const raw = edition?.[camel] ?? edition?.[snake]
  // The API passes database rows, whose dates are `Date` objects.
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw.toISOString()
  return typeof raw === "string" && raw.trim() ? raw : null
}

export type EditionDates = {
  registrationOpensAt: string | null
  registrationClosesAt: string | null
  startsAt: string | null
  endsAt: string | null
}

/** Public edition dates (API camelCase, tolerating snake_case rows). */
export function editionDates(edition: Edition): EditionDates {
  return {
    registrationOpensAt: pick(edition, "registrationOpensAt", "registration_opens_at"),
    registrationClosesAt: pick(edition, "registrationClosesAt", "registration_closes_at"),
    startsAt: pick(edition, "startsAt", "starts_at"),
    endsAt: pick(edition, "endsAt", "ends_at"),
  }
}

/** Registration is open while the edition is in `registration` and the window has not closed. */
export function isRegistrationOpen(edition: Edition, now: number = Date.now()): boolean {
  const status = typeof edition?.status === "string" ? edition.status.toLowerCase() : ""
  if (status !== "registration" && status !== "registrations") return false
  const { registrationOpensAt, registrationClosesAt } = editionDates(edition)
  const opens = registrationOpensAt ? Date.parse(registrationOpensAt) : Number.NaN
  const closes = registrationClosesAt ? Date.parse(registrationClosesAt) : Number.NaN
  if (!Number.isNaN(opens) && now < opens) return false
  if (!Number.isNaN(closes) && now > closes) return false
  return true
}

/**
 * Staff applications have their own window (`scheduleOptions`), apart from the players':
 * without dates they stay open until the edition ends.
 */
export function isStaffRegistrationOpen(edition: Edition, now: number = Date.now()): boolean {
  if (edition?.status === "completed" || edition?.status === "archived") return false
  const { scheduleOptions } = readEditionSettings(edition?.settings)
  const time = (value: unknown) => (typeof value === "string" ? Date.parse(value) : Number.NaN)
  const opens = time(scheduleOptions?.staffRegistrationStartsAt)
  const closes = time(scheduleOptions?.staffRegistrationEndsAt)
  return !(now < opens) && !(now > closes)
}

export function editionTeamSize(edition: Edition): number | null {
  const raw = edition?.teamSize ?? edition?.team_size
  const n = typeof raw === "number" ? raw : Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function editionTeamRoster(edition: Edition): number | null {
  const raw = edition?.teamRoster ?? edition?.team_roster
  const n = typeof raw === "number" ? raw : Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** 1v1 / solo entries: registering a player creates their own team from osu! profile. */
export function isIndividualEdition(edition: Edition): boolean {
  return editionTeamSize(edition) === 1
}

/** `players` (players form teams) or `staff` (hosts assign teams). */
export function editionTeamFormation(edition: Edition): "players" | "staff" {
  return normalizeTeamFormationMode(edition?.teamFormationMode ?? edition?.team_formation_mode)
}
