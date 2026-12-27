"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef } from "react"

/** Long enough to tell aiming at a link from crossing it. */
const HOVER_MS = 80

/**
 * `onPointerEnter` / `onFocus` handler that loads a page before the click. Next only prefetches
 * the loading state of dynamic pages, so without it every click waits for the server.
 */
export function usePrefetch() {
  const router = useRouter()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  return useCallback(
    (href: string | null) => {
      clearTimeout(timer.current)
      if (href) timer.current = setTimeout(() => router.prefetch(href), HOVER_MS)
    },
    [router],
  )
}
