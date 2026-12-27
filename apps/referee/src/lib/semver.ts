/** Compare dotted semver-ish strings. Returns -1 / 0 / 1. */
export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0)
  const pb = b.replace(/^v/, "").split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0)
  const n = Math.max(pa.length, pb.length)
  for (let i = 0; i < n; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x < y) return -1
    if (x > y) return 1
  }
  return 0
}
