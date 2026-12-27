/** Extract an osu! match id from a bare id or common match URLs. */
export function parseOsuMatchId(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  if (/^\d+$/.test(value)) return value

  const patterns = [
    /osu\.ppy\.sh\/community\/matches\/(\d+)/i,
    /osu\.ppy\.sh\/matches\/(\d+)/i,
    /(?:^|\/)mp\/(\d+)/i,
    /\bmatch\s*[_#-]?\s*(\d+)/i,
  ]
  for (const pattern of patterns) {
    const match = value.match(pattern)
    if (match?.[1]) return match[1]
  }
  return null
}
