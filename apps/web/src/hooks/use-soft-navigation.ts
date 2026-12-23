"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useTransition, type RefObject } from "react"
import { softFormHref, softLinkHref } from "@/lib/soft-navigation"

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

/**
 * Links and GET forms inside raw HTML navigate like `<Link>`: without it each click downloads
 * and starts the whole site again. Returns whether a page is on its way.
 */
export function useSoftNavigation(ref: RefObject<HTMLElement | null>, enabled: boolean): boolean {
  const router = useRouter()
  const prefetch = usePrefetch()
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    const root = ref.current
    if (!root || !enabled) return
    const go = (event: Event, href: string | null) => {
      if (!href) return
      event.preventDefault()
      startTransition(() => router.push(href))
    }
    const anchorOf = (event: Event) => (event.target instanceof Element ? event.target.closest("a") : null)
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      go(event, softLinkHref(anchorOf(event), window.location))
    }
    const onSubmit = (event: SubmitEvent) => {
      if (event.defaultPrevented || !(event.target instanceof HTMLFormElement)) return
      go(event, softFormHref(event.target, event.submitter, window.location))
    }
    const onHover = (event: Event) => prefetch(softLinkHref(anchorOf(event), window.location))
    root.addEventListener("click", onClick)
    root.addEventListener("submit", onSubmit)
    root.addEventListener("pointerover", onHover)
    root.addEventListener("focusin", onHover)
    return () => {
      root.removeEventListener("click", onClick)
      root.removeEventListener("submit", onSubmit)
      root.removeEventListener("pointerover", onHover)
      root.removeEventListener("focusin", onHover)
    }
  }, [enabled, prefetch, ref, router])

  return pending
}
