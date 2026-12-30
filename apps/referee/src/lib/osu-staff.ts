import { readEditionSettings } from "@osutourney/contracts/stored-edition-settings";
/** Bancho `!mp addref` / invite need the osu! username — never Discord fallback. */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function osuNameOf(row: Record<string, unknown>): string {
  const user = asRecord(row.user) ?? {}
  const profile = asRecord(row.profile) ?? asRecord(user.profile) ?? {}
  const osuIdentity = asRecord(profile.osuIdentity) ?? asRecord(profile.osu_identity) ?? {}
  return String(
    row.osuUsername ??
      row.osu_username ??
      user.osuUsername ??
      user.osu_username ??
      osuIdentity.username ??
      "",
  ).trim()
}

/** Bancho usernames: spaces → `_`, compare case-insensitively. */
function normalizeOsuName(name: string): string {
  return name.trim().replace(/\s+/g, "_").toLowerCase()
}

function staffRowId(row: Record<string, unknown>): string {
  return String(row.id ?? row.user_id ?? row.userId ?? "")
}

/** Tournament | Edition when both differ; otherwise whichever is present. */
export function broadcastTournamentLabel(tournamentName: string, editionName: string): string {
  const tournament = tournamentName.trim()
  const edition = editionName.trim()
  if (tournament && edition && tournament.toLowerCase() !== edition.toLowerCase()) {
    return `${tournament} | ${edition}`
  }
  return tournament || edition
}

export function editionAbbreviation(edition: Record<string, unknown>): string {
  const settings = readEditionSettings(edition.settings)
  return String(
    edition.shortName ??
      edition.short_name ??
      settings.shortName ??
      settings.short_name ??
      settings.tournament_short ??
      settings.tournamentShort ??
      "OT",
  )
}
