import type { BbxEditionContext, BbxTournamentContext } from '@osutourney/contracts/bbx-context';
import { BBX_EDITION_VIEWS, type BbxEditionView } from '@osutourney/contracts/bbx-context';
import { type SiteSheetDto } from '@osutourney/contracts/site-templates';
import { notFound } from "next/navigation"
import { isNotFound, serverApiGet } from "@/lib/server-api"
import { BbxClientView, BbxServerView } from "./bbx-live-view"
import { BbxRuntime } from "./bbx-runtime"
import { renderSheet } from "./bbx-render"
import { bbxMessages, contextLanguage } from "./bbx-sheet"
import type { SitePagesScope } from "./site-pages-api"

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
 * The sheet a view renders with, read from the database on every visit: a saved sheet shows on
 * the next request, on every replica. An edition or tournament that does not exist answers 404.
 */
function readSheet(path: string): Promise<SiteSheetDto> {
  return serverApiGet<SiteSheetDto>(path, { revalidate: false }).catch((error: unknown) => {
    if (isNotFound(error)) notFound()
    throw error
  })
}

/**
 * An edition view of the public site, rendered from its bbxlang sheet: the one staff
 * published for `view`, else the shared template. Public views render on the server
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
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const query = bbxContextQuery(view, lng, searchParams, entityId)
  const realtime = manifest.realtime?.length ? { editionId, prefixes: manifest.realtime } : undefined
  const preview = Boolean(first(searchParams.preview))

  const [sheet, context] = await Promise.all([
    readSheet(`/site/editions/${encodeURIComponent(editionId)}/sheets/${view}`),
    manifest.personal || preview
      ? null
      : serverApiGet<BbxEditionContext | BbxTournamentContext>(
          `/bbx/editions/${encodeURIComponent(editionId)}/context?${query}`,
          { revalidate: false },
        ).catch((error: unknown) => {
          // Draft editions have no public context: the browser retries with the staff session.
          console.warn(`bbx context ${editionId}/${view}`, error instanceof Error ? error.message : error)
          return null
        }),
  ])

  if (!context) {
    if (!manifest.personal) query.set("preview", "1")
    return (
      <BbxClientView
        sheet={sheet}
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
      view={renderSheet(sheet.source, context, bbxMessages(contextLanguage(context, lng)))}
      lng={lng}
      locale={contextLanguage(context, lng)}
      editionId={editionId}
      base={base}
      realtime={realtime}
    />
  )
}

/** The tournament hub page: published sheet or shared template, server-rendered. */
export async function BbxTournamentPage({ lng, tournamentId }: { lng: string; tournamentId: string }) {
  const [sheet, context] = await Promise.all([
    readSheet(`/site/tournaments/${encodeURIComponent(tournamentId)}/sheets/home`),
    serverApiGet<BbxEditionContext | BbxTournamentContext>(
      `/bbx/tournaments/${encodeURIComponent(tournamentId)}/context?view=home&lng=${lng === "en" ? "en" : "es"}`,
      { revalidate: false },
    ).catch((error: unknown) => {
      if (isNotFound(error)) notFound()
      throw error
    }),
  ])
  return <BbxRuntime navigate className="bbx-view" view={renderSheet(sheet.source, context, bbxMessages(contextLanguage(context, lng)))} locale={contextLanguage(context, lng)} />
}

/**
 * A custom page (`/pages/:slug`) of an edition or a tournament: its sheet gets the common
 * blocks (tournament, edition, nav…) and `t`. Server component.
 */
export async function BbxCustomPage({ lng, scope, source }: { lng: string; scope: SitePagesScope; source: string }) {
  // The same data as the preview of the editor.
  const view = scope.kind === "edition" ? "rules" : "home"
  const context = await serverApiGet<BbxEditionContext | BbxTournamentContext>(
    `/bbx/${scope.kind}s/${encodeURIComponent(scope.id)}/context?view=${view}&lng=${lng === "en" ? "en" : "es"}`,
    { revalidate: false },
  ).catch((error: unknown) => {
    console.warn(`bbx context ${scope.kind} ${scope.id}/page`, error instanceof Error ? error.message : error)
    return {}
  })
  const locale = contextLanguage(context, lng)
  return (
    <BbxRuntime
      navigate
      className="bbx-view"
      view={renderSheet(source, context, bbxMessages(locale))}
      locale={locale}
    />
  )
}
