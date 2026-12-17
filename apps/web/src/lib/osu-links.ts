export function osuUserProfileUrl(osuId?: string | number | null): string | null {
  if (osuId == null || String(osuId).trim() === "") return null
  return `https://osu.ppy.sh/users/${String(osuId).trim()}`
}