/** Append `?preview=1` so draft portal preview survives in-app navigation. */
export function withPortalPreview(path: string, preview: boolean): string {
  if (!preview) return path
  const sep = path.includes("?") ? "&" : "?"
  return `${path}${sep}preview=1`
}

export function isPreviewQueryParam(value: string | null | undefined): boolean {
  return value === "1" || value === "true"
}
