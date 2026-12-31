"use client"

import type { BbxEditionContext, BbxTournamentContext } from '@osutourney/contracts/bbx-context';
import type { View } from "@bbxlang/html"
import { isApiError } from "@osutourney/api-client"
import type { SiteSheetDto } from '@osutourney/contracts/site-templates';
import { Button, EmptyState, LoadingState } from "@osutourney/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { apiGet } from "@/lib/api"
import { useBbxSiteActions } from "./bbx-actions"
import { BbxRuntime } from "./bbx-runtime"
import { bbxMessages, contextLanguage } from "./bbx-sheet"

type Realtime = { editionId: string; prefixes: string[] }

/** A view the server already rendered: actions, and a server refresh on realtime events. */
export function BbxServerView({
  view,
  lng,
  locale,
  editionId,
  base,
  realtime,
}: {
  view: View
  lng: string
  /** Language the sheet was written in. */
  locale: string
  editionId: string
  base: string
  realtime?: Realtime
}) {
  const router = useRouter()
  const refresh = useCallback(() => router.refresh(), [router])
  const actions = useBbxSiteActions({ lng, editionId, base, teamId: null, refresh })
  return (
    <BbxRuntime
      navigate
      className="bbx-view"
      view={view}
      actions={actions}
      locale={locale}
      realtime={realtime}
      onRealtime={refresh}
    />
  )
}

/**
 * A view rendered in the browser: personal views (`me` needs the visitor's session cookie,
 * which only the browser sends to the API) and staff previews of draft editions.
 */
export function BbxClientView({
  sheet,
  lng,
  editionId,
  base,
  query,
  realtime,
}: {
  sheet: SiteSheetDto
  lng: string
  editionId: string
  base: string
  /** Query string of `/bbx/editions/:id/context`. */
  query: string
  realtime?: Realtime
}) {
  const { t } = useSiteI18n(lng)
  // The API answers anonymously (200) once the short access cookie is gone, so nothing would
  // renew it: ask only after the session is settled.
  const { user, loading: authLoading } = useAuth()
  const context = useQuery({
    queryKey: ["bbx-context", editionId, query, user?.id ?? null],
    enabled: !authLoading,
    queryFn: () => apiGet<BbxEditionContext | BbxTournamentContext>(`/bbx/editions/${encodeURIComponent(editionId)}/context?${query}`),
    // The list stays while a filter loads, so the search box keeps its focus.
    placeholderData: keepPreviousData,
  })
  const refetch = context.refetch
  const refresh = useCallback(() => void refetch(), [refetch])
  const me = context.data && "me" in context.data ? context.data.me : null
  const actions = useBbxSiteActions({
    lng,
    editionId,
    base,
    teamId: me?.teamId != null ? String(me.teamId) : null,
    refresh,
  })
  const locale = contextLanguage(context.data ?? {}, lng)
  const messages = useMemo(() => bbxMessages(locale), [locale])
  const [view, setView] = useState<View | null | false>(null)

  // The renderer (WebAssembly) loads only on pages that render in the browser.
  useEffect(() => {
    if (!context.data) return
    let alive = true
    const data = context.data
    import("./bbx-render")
      .then(({ renderSheet }) => alive && setView(renderSheet(sheet.source, data, messages)))
      .catch((error: unknown) => {
        console.error("bbxlang renderer failed to load", error)
        if (alive) setView(false)
      })
    return () => {
      alive = false
    }
  }, [context.data, messages, sheet])

  if (authLoading || context.isLoading || (context.data && view === null)) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }
  if (!context.data || !view) {
    const missing = isApiError(context.error) && [401, 403, 404].includes(context.error.status)
    return missing ? (
      <EmptyState title={t("edition.notFound")} description={t("edition.notFoundHint")} />
    ) : (
      <EmptyState title={t("edition.failedEdition")} description={t("edition.tryLater")}>
        <Button variant="outline" onClick={refresh}>
          {t("status.tryAgain")}
        </Button>
      </EmptyState>
    )
  }
  return (
    <BbxRuntime
      navigate
      className="bbx-view"
      view={view}
      actions={actions}
      locale={locale}
      realtime={realtime}
      onRealtime={refresh}
    />
  )
}
