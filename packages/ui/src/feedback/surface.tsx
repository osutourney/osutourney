"use client"

import { useEffect } from "react"
import { playSound } from "./sound"

/** Gives a window its own voice: put it inside what is only mounted while open. */
export function SurfaceSound({ kind }: { kind: "dialog" | "drawer" }) {
  useEffect(() => {
    playSound(`${kind}-open`)
    return () => playSound(`${kind}-close`)
  }, [kind])
  return null
}
