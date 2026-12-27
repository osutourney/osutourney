"use client"

import { setUiPortalContainer } from "@osutourney/ui"
import { useEffect, useState } from "react"

/**
 * Registers a themed shell root as the host of Dialog, Select, Popover, Sheet and
 * Tooltip portals, so they inherit the tournament/edition theme variables set on it.
 * Pass the returned callback as the shell element's `ref`.
 */
export function useUiPortalHost() {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!host) return
    setUiPortalContainer(host)
    return () => setUiPortalContainer(null)
  }, [host])
  return setHost
}
