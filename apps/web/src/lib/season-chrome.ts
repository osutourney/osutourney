/**
 * Seasonal tint + particles only on platform main pages — not tournament
 * dashboards, public tournament/edition portals, or team sheets.
 */
export function seasonChromeAllowed(pathname: string | null | undefined): boolean {
  if (!pathname) return true
  const parts = pathname.split("/").filter(Boolean)
  const hasLocale = parts.length > 0 && /^[a-z]{2}(-[A-Za-z]{2})?$/.test(parts[0]!)
  const absolute = pathname.startsWith("/") ? pathname : `/${pathname}`
  const rest = hasLocale ? `/${parts.slice(1).join("/")}` : absolute
  const path = rest === "/" ? "/" : rest.replace(/\/+$/, "") || "/"
  if (path === "/dashboard" || path.startsWith("/dashboard/")) return false
  // Operations is a work console: nothing drifts over its tables.
  if (path === "/ops" || path.startsWith("/ops/")) return false
  // Platform tournament directory keeps FX; a specific tournament/edition site does not.
  if (path.startsWith("/tournaments/")) return false
  if (path === "/sheets" || path.startsWith("/sheets/")) return false
  return true
}
