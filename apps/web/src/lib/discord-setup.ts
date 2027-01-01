/** The Discord setup model lives in `rules`, so the API and the worker read it the same way. */
export * from "@osutourney/rules/discord-setup"

export function colorToHex(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, "0").toUpperCase()}`
}

export function hexToColor(hex: string): number {
  const raw = hex.replace("#", "")
  if (!/^[0-9a-f]{6}$/i.test(raw)) return 0x95a5a6
  return Number.parseInt(raw, 16)
}
