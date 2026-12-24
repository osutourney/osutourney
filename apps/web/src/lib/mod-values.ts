/** `["EZHD=2"]` ↔ `{ EZHD: 2 }`: a number for a mod or a combination, written as a chip. */
export function modValueTokens(values: Record<string, number> | null | undefined): string[] {
  return Object.entries(values ?? {}).map(([mods, value]) => `${mods}=${value}`)
}

/** `null` when a chip does not read as `MODS=number`. */
export function parseModValues(tokens: readonly string[]): Record<string, number> | null {
  const out: Record<string, number> = {}
  for (const token of tokens) {
    const match = /^([A-Z]{2}(?:[A-Z]{2})*)=(\d+(?:\.\d+)?)$/.exec(token.trim().toUpperCase())
    if (!match || Number(match[2]) <= 0) return null
    out[match[1]!] = Number(match[2])
  }
  return out
}
