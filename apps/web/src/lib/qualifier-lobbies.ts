import { readLobbySettings } from "@osutourney/contracts/lobby-settings"
type Row = Record<string, unknown>

const asRow = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {}

function isQualifierRound(round: Row): boolean {
  const settings = asRow(round.settings)
  const code = String(settings.code ?? settings.roundCode ?? round.name ?? "").toLowerCase()
  return String(settings.type ?? "").toLowerCase() === "qualifiers" || code.includes("qualif")
}

/** Lobbies a team can still move into: of a qualifier round, not a bracket match, not started. */
export function openQualifierLobbies(lobbies: readonly Row[], rounds: readonly Row[]): Row[] {
  const qualifiers = new Set(rounds.filter(isQualifierRound).map((round) => String(round.id)))
  return lobbies.filter((lobby) =>
    qualifiers.has(String(lobby.round_id ?? ""))
    && readLobbySettings(lobby.settings).bracket_node_id == null
    && String(lobby.status ?? "scheduled") === "scheduled")
}
