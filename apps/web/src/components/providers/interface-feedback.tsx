"use client"

import { enableFeedback } from "@osutourney/ui"
import { useEffect } from "react"

/** Ripple, press sounds and tooltips for the whole site. */
export function InterfaceFeedback() {
  useEffect(() => enableFeedback(), [])
  return null
}
