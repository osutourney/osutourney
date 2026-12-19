import { viewOverride, type SiteViewKey } from "@osutourney/contracts"
import type { ReactNode } from "react"
import { fetchSiteEditionPages, fetchSiteTournamentPages } from "@/lib/site-seo"
import { BBCodeView } from "./bbcode-view"

/**
 * A static site view that a BBCode sheet may replace. Renders the published sheet for
 * `viewKey` when there is one, otherwise the static `fallback`. Server component.
 */
export async function SiteView({
  scope,
  viewKey,
  fallback,
}: {
  scope: { kind: "edition" | "tournament"; id: string | number }
  viewKey: SiteViewKey
  fallback: ReactNode
}) {
  const pages =
    scope.kind === "edition"
      ? await fetchSiteEditionPages(scope.id)
      : await fetchSiteTournamentPages(scope.id)
  const sheet = viewOverride(pages, viewKey)
  if (!sheet?.bbcode) return fallback
  return <BBCodeView source={sheet.bbcode} />
}
