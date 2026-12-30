import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"
import { readTournamentSettings as readStoredTournamentSettings } from "@osutourney/contracts/stored-tournament-settings"
export type EditionRow = Record<string, unknown>

export type EditionFilterValues = {
  q: string
  teamSize: string
  country: string
  timezone: string
  gamemode: string
  rank: string
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function editionCountries(row: EditionRow): string[] {
  if (!Array.isArray(row.countries)) return []
  return row.countries.map((c) => text(c).toUpperCase()).filter(Boolean)
}

/** Edition time zone override, else the tournament one, else UTC. */
export function editionTimezone(row: EditionRow, tournamentSettings: unknown): string {
  const own = readStoredEditionSettings(row.settings).timezone
  const inherited = readStoredTournamentSettings(tournamentSettings).timezone
  return text(own) || text(inherited) || "UTC"
}

/** A rank filter matches when it falls inside the edition's rank range (open ends allowed). */
function rankMatches(row: EditionRow, rank: number): boolean {
  const min = num(row.minRank)
  const max = num(row.maxRank)
  if (min !== null && rank < min) return false
  if (max !== null && rank > max) return false
  return true
}

export function filterEditions(
  rows: EditionRow[],
  filters: EditionFilterValues,
  tournamentSettings: unknown,
): EditionRow[] {
  const q = filters.q.trim().toLowerCase()
  const rank = Number(filters.rank)
  const rankActive = filters.rank.trim() !== "" && Number.isFinite(rank)

  return rows.filter((row) => {
    if (q && !`${text(row.name)} ${text(row.shortName)}`.toLowerCase().includes(q)) return false
    if (filters.teamSize && String(row.teamSize ?? "") !== filters.teamSize) return false
    if (filters.gamemode && text(row.gamemode) !== filters.gamemode) return false
    if (filters.country && !editionCountries(row).includes(filters.country)) return false
    if (filters.timezone && editionTimezone(row, tournamentSettings) !== filters.timezone) {
      return false
    }
    if (rankActive && !rankMatches(row, rank)) return false
    return true
  })
}

export type EditionFilterOptions = {
  teamSizes: string[]
  countries: string[]
  timezones: string[]
  gamemodes: string[]
}

/** Distinct values present in the loaded editions, so selects only offer real choices. */
export function editionFilterOptions(
  rows: EditionRow[],
  tournamentSettings: unknown,
): EditionFilterOptions {
  const teamSizes = new Set<string>()
  const countries = new Set<string>()
  const timezones = new Set<string>()
  const gamemodes = new Set<string>()
  for (const row of rows) {
    if (row.teamSize !== undefined && row.teamSize !== null) teamSizes.add(String(row.teamSize))
    for (const country of editionCountries(row)) countries.add(country)
    timezones.add(editionTimezone(row, tournamentSettings))
    if (text(row.gamemode)) gamemodes.add(text(row.gamemode))
  }
  const sorted = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return {
    teamSizes: sorted(teamSizes),
    countries: sorted(countries),
    timezones: sorted(timezones),
    gamemodes: sorted(gamemodes),
  }
}
