"use client"

import { useEffect, useState } from "react"

export type Bbxlang = typeof import("@bbxlang/html/editor")

/** Loaded on demand: the editor build (render + lint in one module) is ~375 KB gzipped. */
let loading: Promise<Bbxlang> | null = null
export const loadBbxlang = () => (loading ??= import("@bbxlang/html/editor"))

/** The editor build of bbxlang, once loaded (`null` while loading, `false` if it failed). */
export function useBbxlang(): Bbxlang | null | false {
  const [bbx, setBbx] = useState<Bbxlang | null | false>(null)
  useEffect(() => {
    let alive = true
    loadBbxlang()
      .then((mod) => alive && setBbx(mod))
      .catch((error: unknown) => {
        console.error("bbxlang failed to load", error)
        if (alive) setBbx(false)
      })
    return () => {
      alive = false
    }
  }, [])
  return bbx
}
