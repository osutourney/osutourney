"use client"

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** Optional portal host (e.g. themed edition root). Default: document body via Base UI. */
let portalHost: HTMLElement | null | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function setUiPortalContainer(el: HTMLElement | null | undefined) {
  portalHost = el
  listeners.forEach((listener) => listener())
}

export function uiPortalContainer(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined
  return portalHost ?? undefined
}

/**
 * The themed host, followed as it changes: popups mounted before their shell registered it
 * would otherwise stay on `body`, outside the theme.
 */
export function useUiPortalContainer(): HTMLElement | undefined {
  return useSyncExternalStore(subscribe, uiPortalContainer, () => undefined)
}

/**
 * Notices that live above every shell (cookies, toasts): inside the themed one while it is on
 * screen, to wear its colors, and in their own place otherwise.
 */
export function ThemedPortal({ children }: { children: ReactNode }): ReactNode {
  const host = useUiPortalContainer()
  return host ? createPortal(children, host) : children
}

/**
 * Host for the popups of one subtree. Fields inside a native modal `<dialog>` need it: nothing
 * outside the dialog can be seen or clicked while it is open.
 */
export const PortalContainerContext = createContext<HTMLElement | null>(null)

/** Where a popup goes and how it is placed: `fixed` in a dialog, whose edge would cut it. */
export function usePortalContainer(): {
  container: HTMLElement | undefined
  positionMethod: "fixed" | "absolute"
} {
  const own = useContext(PortalContainerContext)
  const host = useUiPortalContainer()
  return { container: own ?? host, positionMethod: own ? "fixed" : "absolute" }
}
