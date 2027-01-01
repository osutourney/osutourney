/** The choices of the new-edition form, and how they become the request and back. */
export type AccessRule = "open" | "rank" | "country"

export const FORMAT_PRESETS = {
  "1v1": { teamSize: 1, teamRoster: 1 },
  "2v2": { teamSize: 2, teamRoster: 3 },
  "3v3": { teamSize: 3, teamRoster: 5 },
  "4v4": { teamSize: 4, teamRoster: 8 },
} as const

export type FormatPreset = keyof typeof FORMAT_PRESETS | "custom"

export type EditionDraft = {
  name: string
  shortName: string
  gamemode: string
  winCondition: string
  preset: FormatPreset
  teamSize: string
  teamRoster: string
  teamFormation: "players" | "staff"
  access: AccessRule
  minRank: string
  maxRank: string
  countries: string[]
  registration: { start: string; end: string }
}

export const EMPTY_DRAFT: EditionDraft = {
  name: "",
  shortName: "",
  gamemode: "osu",
  winCondition: "score",
  preset: "4v4",
  teamSize: "4",
  teamRoster: "8",
  teamFormation: "players",
  access: "open",
  minRank: "",
  maxRank: "",
  countries: [],
  registration: { start: "", end: "" },
}

export const positive = (value: string) => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : null
}

export function withPreset(preset: FormatPreset): Partial<EditionDraft> {
  if (preset === "custom") return { preset }
  const { teamSize, teamRoster } = FORMAT_PRESETS[preset]
  return { preset, teamSize: String(teamSize), teamRoster: String(teamRoster) }
}

/** Request fields of the draft; `toInstant` reads a wall-clock date in the tournament time zone. */
export function editionPayload(draft: EditionDraft, toInstant: (wallClock: string) => string | null) {
  const { start, end } = draft.registration
  return {
    name: draft.name.trim(),
    status: "draft",
    ...(draft.shortName.trim() ? { shortName: draft.shortName.trim() } : {}),
    gamemode: draft.gamemode,
    winCondition: draft.winCondition,
    teamSize: positive(draft.teamSize) ?? 4,
    teamRoster: positive(draft.teamRoster) ?? 8,
    teamFormationMode: draft.teamFormation,
    minRank: draft.access === "rank" ? positive(draft.minRank) : null,
    maxRank: draft.access === "rank" ? positive(draft.maxRank) : null,
    countries: draft.access === "country" ? draft.countries : [],
    ...(start ? { registrationOpensAt: toInstant(start) } : {}),
    ...(end ? { registrationClosesAt: toInstant(end) } : {}),
  }
}

/** Base setup of an earlier edition: no name, dates, players or results. */
export function draftFromEdition(edition: Record<string, unknown>): Partial<EditionDraft> {
  const teamSize = Number(edition.teamSize ?? edition.team_size) || 4
  const teamRoster = Number(edition.teamRoster ?? edition.team_roster) || teamSize
  const preset = (Object.keys(FORMAT_PRESETS) as (keyof typeof FORMAT_PRESETS)[]).find(
    (key) => FORMAT_PRESETS[key].teamSize === teamSize && FORMAT_PRESETS[key].teamRoster === teamRoster,
  )
  const minRank = edition.minRank ?? edition.min_rank
  const maxRank = edition.maxRank ?? edition.max_rank
  const countries = Array.isArray(edition.countries) ? edition.countries.map(String) : []
  const rankAccess: AccessRule = minRank || maxRank ? "rank" : "open"
  const access: AccessRule = countries.length ? "country" : rankAccess
  return {
    gamemode: String(edition.gamemode ?? "osu"),
    winCondition: String(edition.winCondition ?? edition.win_condition ?? "score"),
    preset: preset ?? "custom",
    teamSize: String(teamSize),
    teamRoster: String(teamRoster),
    teamFormation: (edition.teamFormationMode ?? edition.team_formation_mode) === "staff" ? "staff" : "players",
    access,
    minRank: minRank ? String(minRank) : "",
    maxRank: maxRank ? String(maxRank) : "",
    countries,
  }
}
