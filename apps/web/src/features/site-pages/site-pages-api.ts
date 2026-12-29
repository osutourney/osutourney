import type { SitePageDto, SitePageInput } from '@osutourney/contracts/site-pages';
import { apiGet, apiSend } from "@/lib/api"

export type SitePagesScope = { kind: "edition" | "tournament"; id: string }

const base = (scope: SitePagesScope) => `/dashboard/${scope.kind}s/${encodeURIComponent(scope.id)}/pages`

export const sitePagesKey = (scope: SitePagesScope) => ["site-pages", scope.kind, scope.id] as const

export function listSitePages(scope: SitePagesScope) {
  return apiGet<SitePageDto[]>(base(scope))
}

export function saveSitePage(scope: SitePagesScope, page: SitePageInput) {
  return apiSend<SitePageDto>(base(scope), "PUT", { page })
}

export function deleteSitePage(scope: SitePagesScope, slug: string) {
  return apiSend<SitePageDto>(`${base(scope)}/${encodeURIComponent(slug)}`, "DELETE")
}
