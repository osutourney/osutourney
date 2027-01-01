"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@osutourney/ui"

type LandingImageSlotProps = {
  src?: string
  alt?: string
  aspectRatio?: string
  fill?: boolean
  className?: string
  placeholderLabel?: string
}

/** Stub PNGs in public/marketing are 1×1 placeholders — treat them as missing art. */
const MIN_REAL_IMAGE_EDGE = 8

type ImageStatus = "pending" | "ok" | "missing"

function isStubImage(img: HTMLImageElement) {
  return img.naturalWidth < MIN_REAL_IMAGE_EDGE || img.naturalHeight < MIN_REAL_IMAGE_EDGE
}

function resolveImageSrc(src: string | undefined | null) {
  if (!src) return undefined
  return src.startsWith("/") ? src : `/marketing/${src}`
}

export function LandingImageSlot({
  src,
  alt = "",
  aspectRatio = "16 / 9",
  fill = false,
  className,
  placeholderLabel,
}: LandingImageSlotProps) {
  const resolvedSrc = resolveImageSrc(src)
  const [status, setStatus] = useState<ImageStatus>(resolvedSrc ? "pending" : "missing")
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    setStatus(resolvedSrc ? "pending" : "missing")
  }, [resolvedSrc])

  useEffect(() => {
    const el = imgRef.current
    if (!el || status !== "pending") return
    if (!el.complete) return
    setStatus(isStubImage(el) ? "missing" : "ok")
  }, [resolvedSrc, status])

  return (
    <div
      className={cn(
        "landing-image-slot",
        fill && "landing-image-slot--fill",
        className,
      )}
      style={fill ? undefined : { aspectRatio }}
    >
      <div className="landing-image-slot__gradient" aria-hidden />
      {status !== "ok" && placeholderLabel ? (
        <span className="landing-image-slot__placeholder" aria-hidden>
          {placeholderLabel}
        </span>
      ) : null}
      {resolvedSrc && status !== "missing" ? (
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt={alt}
          className="landing-image-slot__img"
          data-loaded={status === "ok" ? "true" : "false"}
          onLoad={(event) => {
            setStatus(isStubImage(event.currentTarget) ? "missing" : "ok")
          }}
          onError={() => {
            setStatus("missing")
          }}
        />
      ) : null}
    </div>
  )
}
