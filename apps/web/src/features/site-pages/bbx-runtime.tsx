"use client"

import { hydrate, type Action } from "bbxlang/runtime"
import { useEffect, useMemo, useRef } from "react"
import { useNotify } from "@/components/notify/toast"
import { matchesAnyPrefix, useRealtimeInvalidate } from "@/features/realtime/use-realtime-room"
import "bbxlang/bbxlang.css"
import "./bbx-theme.css"

/**
 * Client island for bbxlang HTML: injects the (already safe) markup and wires the runtime
 * (`[tabs]`, `[modal]`, `[copy]`, `[time]` and `action=`). Errors thrown by an action show
 * as a toast. With `realtime`, edition events matching its prefixes call `onRealtime`
 * (debounced), so the view renders again with fresh data.
 */
export function BbxRuntime({
  html,
  className,
  actions,
  locale,
  realtime,
  onRealtime,
}: {
  html: string
  className?: string
  actions?: Record<string, Action>
  locale?: string
  realtime?: { editionId: string; prefixes: string[] }
  onRealtime?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const notify = useNotify()
  const handlers = useRef(actions)
  handlers.current = actions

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

  return <div ref={ref} className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
