"use client"

import { Button, EmptyState, Text, Toolbar } from "@osutourney/ui"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

type RevealSlide = {
  id?: string
  order?: number
  templateId?: string
  content?: {
    title?: string
    subtitle?: string
    mediaUrl?: string
    snapshot?: Record<string, unknown>
  }
}

type RevealPayload = {
  id?: string
  name?: string
  kind?: string
  editionName?: string
  theme?: Record<string, unknown>
  slides?: RevealSlide[]
}

function isVideoUrl(url?: string | null) {
  if (!url) return false
  return /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(url)
}

export function RevealPresentView({ reveal }: { reveal: RevealPayload }) {
  const { t } = useSiteI18n()
  const rootRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | null>(null)
  const slides = useMemo(
    () => [...(reveal.slides ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [reveal.slides],
  )
  const [index, setIndex] = useState(0)
  const [chromeVisible, setChromeVisible] = useState(true)

  const goPrev = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1))
  }, [])
  const goNext = useCallback(() => {
    setIndex((current) => Math.min(Math.max(slides.length - 1, 0), current + 1))
  }, [slides.length])

  const bumpChrome = useCallback(() => {
    setChromeVisible(true)
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setChromeVisible(false), 2500)
  }, [])

  useEffect(() => {
    setIndex(0)
    bumpChrome()
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [bumpChrome, reveal.id])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault()
        goPrev()
      } else if (
        event.key === "ArrowRight" ||
        event.key === "PageDown" ||
        event.key === " "
      ) {
        event.preventDefault()
        goNext()
      } else if (event.key.toLowerCase() === "f") {
        event.preventDefault()
        bumpChrome()
        const el = rootRef.current
        if (!el) return
        if (document.fullscreenElement) void document.exitFullscreen()
        else void el.requestFullscreen?.()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [bumpChrome, goNext, goPrev])

  const slide = slides[index]
  const media = slide?.content?.mediaUrl
  const title =
    slide?.content?.title ??
    (typeof slide?.content?.snapshot?.title === "string"
      ? slide.content.snapshot.title
      : undefined)
  const subtitle = slide?.content?.subtitle

  if (!slides.length) {
    return <EmptyState title={t("common.empty")} />
  }

  return (
    <div
      ref={rootRef}
      className="reveal-present"
      role="dialog"
      aria-modal="true"
      aria-label={t("reveals.presentTitle")}
      onMouseMove={bumpChrome}
    >
      <div className="reveal-present__slide">
        {media ? (
          isVideoUrl(media) ? (
            <video className="reveal-present__media" src={media} autoPlay muted controls />
          ) : (
            <img className="reveal-present__media" src={media} alt="" />
          )
        ) : null}
        {title ? <h1 className="reveal-present__title">{title}</h1> : null}
        {subtitle ? <p className="reveal-present__subtitle">{subtitle}</p> : null}
        {!title && !subtitle && !media ? (
          <Text muted>{t("reveals.slideN", { n: index + 1 })}</Text>
        ) : null}
      </div>

      <div
        className={`reveal-present__chrome${chromeVisible ? "" : " is-hidden"}`}
      >
        <div>
          <Text style={{ color: "inherit", opacity: 0.8 }}>
            {reveal.editionName ?? reveal.name ?? "Reveal"}
          </Text>
          <Text style={{ color: "inherit" }}>
            {index + 1} / {slides.length}
          </Text>
        </div>
        <Toolbar>
          <Button size="sm" variant="secondary" onClick={goPrev} disabled={index <= 0}>
            {t("common.previous")}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={goNext}
            disabled={index >= slides.length - 1}
          >
            {t("common.next")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const el = rootRef.current
              if (!el) return
              if (document.fullscreenElement) void document.exitFullscreen()
              else void el.requestFullscreen?.()
            }}
          >
            {t("reveals.fullscreen")}
          </Button>
        </Toolbar>
      </div>
    </div>
  )
}
