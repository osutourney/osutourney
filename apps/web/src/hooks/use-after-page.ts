"use client"

import { useEffect, useState } from "react"

/** False while the page asks for its own data, then true: for reads that only feed extras. */
export function useAfterPage(delayMs = 600): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), delayMs)
    return () => clearTimeout(timer)
  }, [delayMs])
  return ready
}
