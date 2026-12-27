"use client"

import { useEffect } from "react"
import { defaultLocale, t } from "@osutourney/i18n"
import { Button } from "@osutourney/ui"
import Link from "next/link"
import "./globals.css"
import "@/components/site-status-page.css"

/**
 * Replaces the root layout when it crashes — must provide its own `<html>` / `<body>`.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const lng = defaultLocale

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang={lng}>
      <body>
        <section className="site-status theme-scope" aria-labelledby="global-error-title">
          <div className="site-status__glow" aria-hidden />
          <div className="site-status__grid" aria-hidden />
          <div className="site-status__inner">
            <p className="site-status__brand">OsuTourney</p>
            <p className="site-status__code" aria-hidden>
              500
            </p>
            <h1 id="global-error-title" className="site-status__title">
              {t(lng, "status.errorTitle")}
            </h1>
            <p className="site-status__body">{t(lng, "status.errorBody")}</p>
            <div className="site-status__actions">
              <Button render={<Link href={`/${lng}`} />}>
                {t(lng, "status.goHome")}
              </Button>
              <Button variant="outline" onClick={reset}>
                {t(lng, "status.tryAgain")}
              </Button>
            </div>
            {error.digest ? (
              <p className="site-status__body" style={{ fontSize: "0.75rem", opacity: 0.65 }}>
                {t(lng, "status.ref", { ref: error.digest })}
              </p>
            ) : null}
          </div>
        </section>
      </body>
    </html>
  )
}
