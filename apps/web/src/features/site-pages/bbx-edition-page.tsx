import {
  BBX_EDITION_VIEWS,
  viewOverride,
  type BbxEditionView,
} from "@osutourney/contracts"
import { defaultEditionTemplate, defaultTournamentTemplate } from "@osutourney/site-templates"
import { notFound } from "next/navigation"
import { fetchSiteEditionPages, fetchSiteTournamentPages } from "@/lib/site-seo"
import { isNotFound, serverApiGet } from "@/lib/server-api"
import { BbxClientView, BbxServerView } from "./bbx-live-view"
import { BbxRuntime } from "./bbx-runtime"
import { renderSheet } from "./bbx-render"
import { bbxMessages } from "./bbx-sheet"

export type BbxSearchParams = Record<string, string | string[] | undefined>

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/** Query of `/bbx/editions/:id/context` for `view`: only the parameters the view takes. */
export function bbxContextQuery(
  view: BbxEditionView,
  lng: string,
  searchParams: BbxSearchParams,
  entityId?: string,
): URLSearchParams {
  const manifest = BBX_EDITION_VIEWS[view]
  const query = new URLSearchParams({ view, lng: lng === "en" ? "en" : "es" })
  const page = first(searchParams.page)
  if (manifest.paginated && page && /^\d+$/.test(page)) query.set("page", page)
  if (manifest.entity && entityId) query.set("id", entityId)
  for (const key of manifest.params ?? []) {
    const value = first(searchParams[key])?.trim()
    if (value) query.set(key, value.slice(0, 64))
  }
  return query
}

/**
 * An edition view of the public site, rendered from its bbxlang sheet: the one staff
 * published for `view`, else the default template. Public views render on the server
 * (SEO, cached context); personal views (`me`) and staff previews render in the browser,
 * which holds the session. Server component.
 */
export async function BbxEditionPage({
  lng,
  tournamentId,
  editionId,
  view,
  searchParams,
  entityId,
}: {
  lng: string
  tournamentId: string
  editionId: string
  view: BbxEditionView
  searchParams: BbxSearchParams
  entityId?: string
}) {
  const manifest = BBX_EDITION_VIEWS[view]
  const pages = await fetchSiteEditionPages(editionId)
  const source = viewOverride(pages, view)?.bbcode || defaultEditionTemplate(view)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const query = bbxContextQuery(view, lng, searchParams, entityId)
  const realtime = manifest.realtime?.length ? { editionId, prefixes: manifest.realtime } : undefined
  const preview = Boolean(first(searchParams.preview))

  const context =
    manifest.personal || preview
      ? null
      : await serverApiGet<Record<string, unknown>>(
          `/bbx/editions/${encodeURIComponent(editionId)}/context?${query}`,
          { revalidate: false },
        ).catch((error: unknown) => {
          // Draft editions have no public context: the browser retries with the staff session.
          console.warn(`bbx context ${editionId}/${view}`, error instanceof Error ? error.message : error)
          return null
        })

  if (!context) {
    if (!manifest.personal) query.set("preview", "1")
    return (
      <BbxClientView
        source={source}
        lng={lng}
        editionId={editionId}
        base={base}
        query={query.toString()}
        realtime={realtime}
      />
    )
  }

  return (
    <BbxServerView
      html={renderSheet(source, context, bbxMessages(lng))}
      lng={lng}
      editionId={editionId}
      base={base}
      realtime={realtime}
    />
  )
}

/** The tournament hub page: published sheet or default template, server-rendered. */
export async function BbxTournamentPage({ lng, tournamentId }: { lng: string; tournamentId: string }) {
  const [pages, context] = await Promise.all([
    fetchSiteTournamentPages(tournamentId),
    serverApiGet<Record<string, unknown>>(
      `/bbx/tournaments/${encodeURIComponent(tournamentId)}/context?view=home&lng=${lng === "en" ? "en" : "es"}`,
      { revalidate: 30 },
    ).catch((error: unknown) => {
      if (isNotFound(error)) notFound()
      throw error
    }),
  ])
  const source = viewOverride(pages, "home")?.bbcode || defaultTournamentTemplate("home")
  return <BbxRuntime className="bbx-view" html={renderSheet(source, context, bbxMessages(lng))} locale={lng} />
}

/**
 * A custom page (`/pages/:slug`): its sheet gets the common blocks (tournament, edition,
 * divisions, nav) and `t`. Server component.
 */
export async function BbxCustomPage({ lng, editionId, source }: { lng: string; editionId: string; source: string }) {
  const context = await serverApiGet<Record<string, unknown>>(
    `/bbx/editions/${encodeURIComponent(editionId)}/context?view=rules&lng=${lng === "en" ? "en" : "es"}`,
    { revalidate: false },
  ).catch((error: unknown) => {
    console.warn(`bbx context ${editionId}/page`, error instanceof Error ? error.message : error)
    return {}
  })
  return <BbxRuntime className="bbx-view" html={renderSheet(source, context, bbxMessages(lng))} locale={lng} />
}
