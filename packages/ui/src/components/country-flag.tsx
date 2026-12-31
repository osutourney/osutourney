"use client"

import { useState } from "react"
import { cn } from "../lib/cn"

export type CountryFlagProps = {
  code: string
  name?: string
  className?: string
  /** Pixel height hint for CDN asset (or diameter when circle). flagcdn supports these heights. */
  size?: 16 | 20 | 24 | 40
  /** Crop the flag into a circle (works across browsers; no emoji). */
  circle?: boolean
}

function normalizeCode(code: string): string {
  return code.trim().toLowerCase()
}

function flagcdnHeight(size: number): 20 | 24 | 40 {
  if (size <= 20) return 20
  if (size <= 24) return 24
  return 40
}

function flagcdnRetinaHeight(size: 20 | 24 | 40): 40 | 80 {
  if (size <= 24) return 40
  return 80
}

/** OS-independent flag via CDN PNG — shared across web and Tauri. */
export function CountryFlag({
  code,
  name,
  className,
  size = 20,
  circle = false,
}: CountryFlagProps) {
  const normalized = normalizeCode(code)
  const [failed, setFailed] = useState(false)
  const label = name ?? code.toUpperCase()
  const cdnSize = flagcdnHeight(size)
  const cdnRetina = flagcdnRetinaHeight(cdnSize)
  const dim = circle ? size : undefined
  const width = circle ? size : Math.round(size * 1.33)
  const height = size

  if (!failed && normalized && normalized.length === 2) {
    return (
      <img
        // An image that failed before hydration never fires `onError`.
        ref={(img) => {
          if (img?.complete && img.naturalWidth === 0) setFailed(true)
        }}
        src={`https://flagcdn.com/h${cdnSize}/${normalized}.png`}
        srcSet={`https://flagcdn.com/h${cdnRetina}/${normalized}.png 2x`}
        width={width}
        height={height}
        alt=""
        title={label}
        loading="lazy"
        decoding="async"
        className={cn(
          "country-flag__img",
          circle ? "country-flag__img-2" : "country-flag__img-3",
          className,
        )}
        style={
          circle
            ? { width: dim, height: dim, minWidth: dim, minHeight: dim }
            : undefined
        }
        onError={() => setFailed(true)}
      />
    )
  }

  return (
    <span
      className={cn(
        "country-flag__text",
        circle ? "country-flag__text-2" : "country-flag__text-3",
        className,
      )}
      style={circle ? { width: size, height: size } : undefined}
      title={label}
    >
      {code.toUpperCase()}
    </span>
  )
}
