"use client"

import type { View } from "@bbxlang/html"
import type { Action } from "@bbxlang/html/runtime"
import { BbxActions, BbxView } from "@bbxlang/react"
import { useRouter } from "next/navigation"
import { useMemo, useTransition } from "react"
import { useNotify } from "@/components/notify/toast"
import { matchesAnyPrefix, useRealtimeInvalidate } from "@/features/realtime/use-realtime-room"
import { sheetComponents } from "./bbx-components"
import { SheetContext } from "./sheet-context"
import "@bbxlang/html/bbxlang.css"
import "@/components/list-filters.css"
import "./bbx-theme.css"

/** Pages of this site; other paths (`/uploads/…`) are files, which the browser opens. */
const isPage = (href: string) => /^\/(es|en)([/?#]|$)/.test(href)

/**
 * Shows a rendered sheet: the components of the site in it (`bbx-components.tsx`), its actions, and
 * the errors they throw as a toast. With `realtime`, edition events matching its prefixes call
 * `onRealtime` (debounced), so the view renders again with fresh data. With `navigate`, links and
 * GET forms change page without reloading the site, and filters apply (not in the editor preview).
 */
export function BbxRuntime({
  view,
  className,
  actions,
  locale,
  realtime,
  onRealtime,
  navigate = false,
}: {
  view: View
  className?: string
  actions?: Record<string, Action>
  locale?: string
  realtime?: { editionId: string; prefixes: string[] }
  onRealtime?: () => void
  navigate?: boolean
}) {
  const notify = useNotify()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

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

  const sheet = useMemo(
    () => ({
      locale,
      applyFilters: navigate
        ? (href: string) => startTransition(() => router.replace(href, { scroll: false }))
        : undefined,
    }),
    [locale, navigate, router],
  )

  return (
    <SheetContext.Provider value={sheet}>
      <BbxActions
        aria-busy={pending || undefined}
        actions={actions}
        locale={locale}
        onError={(error, action) => {
          console.error(`bbx action ${action}`, error)
          notify.error(error)
        }}
        onNavigate={navigate
          ? (href) => {
              if (isPage(href)) startTransition(() => router.push(href))
              else window.location.assign(href)
            }
          : undefined}
        onPrefetch={navigate ? (href) => isPage(href) && router.prefetch(href) : undefined}
      >
        <BbxView view={view} components={sheetComponents} className={className} />
      </BbxActions>
    </SheetContext.Provider>
  )
}
