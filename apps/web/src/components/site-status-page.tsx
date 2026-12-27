"use client"

import { Button } from "@osutourney/ui"
import { isLocale } from "@osutourney/i18n"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import "./site-status-page.css"

export type SiteStatusKind = "notFound" | "error"

export function SiteStatusPage({
  kind,
  lng: lngProp,
  onRetry,
  digest,
}: {
  kind: SiteStatusKind
  lng?: string
  onRetry?: () => void
  digest?: string
}) {
  // The root 404 is prerendered without a route: it learns its language from the address.
  const [pathLng, setPathLng] = useState<string>()
  useEffect(() => {
    const segment = window.location.pathname.split("/")[1] ?? ""
    if (isLocale(segment)) setPathLng(segment)
  }, [])
  const { lng, t } = useSiteI18n(pathLng ?? lngProp)
  const base = `/${lng}`
  const code = kind === "notFound" ? "404" : "500"
  const titleKey = kind === "notFound" ? "status.notFoundTitle" : "status.errorTitle"
  const bodyKey = kind === "notFound" ? "status.notFoundBody" : "status.errorBody"

  return (
    <section className="site-status theme-scope" aria-labelledby="site-status-title">
      <div className="site-status__glow" aria-hidden />
      <div className="site-status__grid" aria-hidden />
      <div className="site-status__inner">
        <p className="site-status__brand">OsuTourney</p>
        <p className="site-status__code" aria-hidden>
          {code}
        </p>
        <h1 id="site-status-title" className="site-status__title">
          {t(titleKey)}
        </h1>
        <p className="site-status__body">{t(bodyKey)}</p>
        <div className="site-status__actions">
          <Button render={<Link href={base} />}>{t("status.goHome")}</Button>
          <Button variant="outline" render={<Link href={`${base}/tournaments`} />}>
            {t("status.browseTournaments")}
          </Button>
          {kind === "error" && onRetry ? (
            <Button variant="ghost" onClick={onRetry}>
              {t("status.tryAgain")}
            </Button>
          ) : null}
        </div>
        {digest ? (
          <p className="site-status__body" style={{ fontSize: "0.75rem", opacity: 0.65 }}>
            {t("status.ref", { ref: digest })}
          </p>
        ) : null}
      </div>
    </section>
  )
}
