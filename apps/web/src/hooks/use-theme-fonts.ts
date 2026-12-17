"use client"

import { useEffect, useMemo } from "react"
import {
  googleFontsHref,
  resolveThemeFonts,
  themeLevels,
} from "@/lib/site-theme-fonts"
import type { ThemeSources } from "@/lib/site-theme"

function levelsOf(sources: ThemeSources | Record<string, unknown> | null | undefined): unknown[] {
  if (!sources) return []
  const isCascade = ["tournament", "edition", "divisions"].some((key) => key in sources)
  return isCascade ? themeLevels(sources as ThemeSources) : [sources]
}

function ensureStylesheet(href: string) {
  if (document.head.querySelector(`link[data-theme-font][href="${href}"]`)) return
  const link = document.createElement("link")
  link.rel = "stylesheet"
  link.href = href
  link.dataset.themeFont = "google"
  document.head.appendChild(link)
}

const registered = new Map<string, FontFace>()

/** Registers one font file; a changed URL for the same family replaces the previous face. */
async function ensureFontFile(family: string, url: string) {
  const current = registered.get(family)
  if (current && (current as FontFace & { __url?: string }).__url === url) return
  if (current) document.fonts.delete(current)
  const face = new FontFace(family, `url("${url}")`, { display: "swap", weight: "100 900" }) as FontFace & { __url?: string }
  face.__url = url
  registered.set(family, face)
  document.fonts.add(await face.load())
}

/**
 * Loads the Google families / uploaded font files chosen in the tournament → edition →
 * division theme cascade so the CSS variables written by `siteThemeStyle` resolve.
 */
export function useThemeFonts(sources: ThemeSources | Record<string, unknown> | null | undefined) {
  const fonts = useMemo(() => resolveThemeFonts(levelsOf(sources)), [sources])
  const googleKey = fonts.googleFamilies.join("|")
  const weightKey = fonts.weights.join(",")
  const filesKey = fonts.fontFiles.map((file) => `${file.family}=${file.url}`).join("\n")

  useEffect(() => {
    if (!googleKey) return
    const weights = weightKey ? weightKey.split(",").map(Number) : []
    ensureStylesheet(googleFontsHref(googleKey.split("|"), weights))
  }, [googleKey, weightKey])

  useEffect(() => {
    if (!filesKey) return
    for (const entry of filesKey.split("\n")) {
      const at = entry.indexOf("=")
      ensureFontFile(entry.slice(0, at), entry.slice(at + 1)).catch((error: unknown) => {
        console.warn("Theme font file could not be loaded; falling back to the default stack.", error)
      })
    }
  }, [filesKey])
}
