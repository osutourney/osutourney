"use client"

import { useEffect } from "react"

/** Asked by the browser before it leaves the page with unsaved text. */
const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

export function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return
    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [unsaved])
}
