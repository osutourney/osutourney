import { Button } from "@osutourney/ui"
import type { RefereeMessageKey } from "../../lib/i18n"

export type RefStatusKind = "notFound" | "error"

type RefStatusPageProps = {
  kind: RefStatusKind
  t: (key: RefereeMessageKey) => string
  onHome?: () => void
  onRetry?: () => void
  digest?: string
}

/** 404 / 500 status surface (web SiteStatusPage parity, no Next Link). */
export function RefStatusPage({ kind, t, onHome, onRetry, digest }: RefStatusPageProps) {
  const code = kind === "notFound" ? "404" : "500"
  const title = kind === "notFound" ? t("statusNotFoundTitle") : t("statusErrorTitle")
  const body = kind === "notFound" ? t("statusNotFoundBody") : t("statusErrorBody")

  return (
    <section className="ref-status theme-scope" aria-labelledby="ref-status-title">
      <div className="ref-status__glow" aria-hidden />
      <div className="ref-status__grid" aria-hidden />
      <div className="ref-status__inner">
        <img className="ref-status__mark" src="/brand/logo-mark.svg" alt="" width={48} height={48} />
        <p className="ref-status__brand">OsuTourney</p>
        <p className="ref-status__code" aria-hidden>
          {code}
        </p>
        <h1 id="ref-status-title" className="ref-status__title">
          {title}
        </h1>
        <p className="ref-status__body">{body}</p>
        <div className="ref-status__actions">
          {onHome ? (
            <Button onClick={onHome}>{t("statusGoHome")}</Button>
          ) : null}
          {kind === "error" && onRetry ? (
            <Button variant="outline" onClick={onRetry}>
              {t("statusTryAgain")}
            </Button>
          ) : null}
        </div>
        {digest ? (
          <p className="ref-status__body" style={{ fontSize: "0.75rem", opacity: 0.65 }}>
            {t("statusRef").replace("{ref}", digest)}
          </p>
        ) : null}
      </div>
    </section>
  )
}
