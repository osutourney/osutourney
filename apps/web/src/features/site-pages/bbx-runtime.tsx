"use client"

import { hydrate, type Action } from "bbxlang/runtime"
import { useEffect, useMemo, useRef } from "react"
import { useNotify } from "@/components/notify/toast"
import { useSoftNavigation } from "@/hooks/use-soft-navigation"
import { matchesAnyPrefix, useRealtimeInvalidate } from "@/features/realtime/use-realtime-room"
import { BbxControls } from "./bbx-controls"
import { withSitePlayers } from "./bbx-players"
import "bbxlang/bbxlang.css"
import "@/components/list-row.css"
import "@/components/entity-chrome.css"
import "@/components/ladder-board.css"
import "@/components/tournament-summary-card.css"
import "@/components/verified-mark.css"
import "@/components/shells/portal-modules.css"
import "@/components/shells/site-tournament-site-detail.css"
import "@/components/site/live-score-strip.css"
import "@/features/mappool/beatmap-card.css"
import "@/features/mappool/poolers-strip.css"
import "@/features/screening/appeal-thread.css"
import "@/features/site/edition-home.css"
import "@/features/site/portal-cards.css"
import "./bbx-icons.css"
import "./bbx-theme.css"
import "./bbx-portal.css"

/**
 * Client island for bbxlang HTML: injects the (already safe) markup and wires the runtime
 * (`[tabs]`, `[modal]`, `[copy]`, `[time]` and `action=`). Errors thrown by an action show
 * as a toast. With `realtime`, edition events matching its prefixes call `onRealtime`
 * (debounced), so the view renders again with fresh data. With `navigate`, links and GET forms
 * change page without reloading the site (not in the editor preview). Songs, lists and pickers
 * are the ones of the site, not the browser's (`BbxControls`).
 */
export function BbxRuntime({
  html: source,
  className,
  actions,
  locale,
  realtime,
  onRealtime,
  navigate = false,
}: {
  html: string
  className?: string
  actions?: Record<string, Action>
  locale?: string
  realtime?: { editionId: string; prefixes: string[] }
  onRealtime?: () => void
  navigate?: boolean
}) {
  const html = useMemo(() => withSitePlayers(source), [source])
  const ref = useRef<HTMLDivElement>(null)
  const notify = useNotify()
  const handlers = useRef(actions)
  handlers.current = actions
  const pending = useSoftNavigation(ref, navigate)

  useEffect(() => {
    if (!ref.current) return
    const names = Object.keys(handlers.current ?? {})
    const bound = Object.fromEntries(
      names.map((name) => [name, (value: unknown, event: Event) => handlers.current?.[name]?.(value, event)]),
    )
    return hydrate(ref.current, {
      actions: bound,
      locale,
      onError: (error, action) => {
        console.error(`bbx action ${action}`, error)
        notify.error(error)
      },
    })
  }, [html, locale, notify])

  const subscription = useMemo(
    () => {
      const editionId = Number(realtime?.editionId)
      return realtime?.prefixes.length && Number.isSafeInteger(editionId) ? { edition_id: editionId } : null
    },
    [realtime?.editionId, realtime?.prefixes.length],
  )
  useRealtimeInvalidate(
    subscription,
    () => onRealtime?.(),
    (event) => matchesAnyPrefix(event, realtime?.prefixes ?? []),
  )

  return (
    <>
      <div ref={ref} className={className} aria-busy={pending || undefined} dangerouslySetInnerHTML={{ __html: html }} />
      <BbxControls root={ref} html={html} locale={locale} />
    </>
  )
}
