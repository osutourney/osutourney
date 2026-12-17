const LINK_LABELS: Record<string, string> = {
  discord: "Discord",
  github: "GitHub",
  twitter: "X",
  website: "Website",
  youtube: "YouTube",
}

export function contributorLinks(links: unknown): { key: string; label: string; href: string }[] {
  if (!links || typeof links !== "object") return []
  const out: { key: string; label: string; href: string }[] = []
  for (const [key, value] of Object.entries(links as Record<string, unknown>)) {
    if (value == null) continue
    const href = String(value).trim()
    if (!href) continue
    out.push({
      key,
      label: LINK_LABELS[key] ?? key,
      href: href.startsWith("http") ? href : `https://${href}`,
    })
  }
  return out
}

export function osuProfileUrl(row: Record<string, unknown>): string | null {
  const id = row.osu_id ?? row.osuId
  if (id == null || String(id).trim() === "") return null
  return `https://osu.ppy.sh/users/${encodeURIComponent(String(id))}`
}

export function osuDisplayName(row: Record<string, unknown>): string | null {
  const name = row.osu_username ?? row.osuUsername
  if (name != null && String(name).trim()) return String(name)
  const id = row.osu_id ?? row.osuId
  if (id != null && String(id).trim()) return String(id)
  return null
}