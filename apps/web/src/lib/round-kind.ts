/** Round classification read from `round.settings` (code / type / status). */
type Row = Record<string, unknown>

const BRACKET_CODES = new Set(["ro64", "ro32", "ro16", "qf", "sf", "f", "gf"])
const STARTED = ["ongoing", "in_progress", "started", "active", "finished", "completed"]

export function roundSettings(row: Row): Row {
  return (row.settings ?? {}) as Row
}

const typeOf = (row: Row) => String(roundSettings(row).type ?? "").toLowerCase()
const codeOf = (row: Row) => String(roundSettings(row).code ?? "").toLowerCase()

export function isQualifierRound(row: Row): boolean {
  return (
    typeOf(row) === "qualifiers"
    || codeOf(row) === "qualifiers"
    || String(row.name ?? "").toLowerCase().includes("qual")
  )
}

export function isGroupsRound(row: Row): boolean {
  return typeOf(row) === "groups" || codeOf(row) === "groups"
}

export function isBracketRound(row: Row): boolean {
  const type = typeOf(row)
  const code = codeOf(row)
  if (type === "qualifiers" || type === "groups") return false
  if (code === "qualifiers" || code === "groups") return false
  if (type === "bracket" || type === "match") return true
  return BRACKET_CODES.has(code)
}

export function isStartedRound(row: Row): boolean {
  return STARTED.includes(String(roundSettings(row).status ?? "").toLowerCase())
}
