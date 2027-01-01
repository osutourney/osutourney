"use client"

import type { ReactNode } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import type { matchDisplayMeta } from "./portal-data"
import "./portal-cards.css"

type Meta = ReturnType<typeof matchDisplayMeta>

/** Compact stream / VOD / Bo / event chips for match cards (portal + live). */
export function MatchMetaChips({
  lng,
  meta,
  roundLabel,
  sideHint,
}: {
  lng?: string
  meta: Meta
  roundLabel?: string | null
  /** e.g. "Red / Blue" when sides are Bancho colours. */
  sideHint?: string | null
}) {
  const { t } = useSiteI18n(lng)
  const chips: { key: string; node: ReactNode }[] = []
  if (roundLabel) chips.push({ key: "round", node: <span className="match-meta-chip">{roundLabel}</span> })
  if (meta.bestOf != null) {
    chips.push({
      key: "bo",
      node: (
        <span className="match-meta-chip match-meta-chip--strong">
          {t("edition.matchBestOf", { n: String(meta.bestOf) })}
        </span>
      ),
    })
  }
  if (meta.eventLabel) {
    chips.push({
      key: "event",
      node: <span className="match-meta-chip">{meta.eventLabel}</span>,
    })
  }
  if (sideHint) {
    chips.push({
      key: "sides",
      node: <span className="match-meta-chip match-meta-chip--muted">{sideHint}</span>,
    })
  }
  if (meta.streamUrl) {
    chips.push({
      key: "stream",
      node: (
        <a
          className="match-meta-chip match-meta-chip--link"
          href={meta.streamUrl}
          target="_blank"
          rel="noreferrer"
        >
          {t("edition.matchStream")}
        </a>
      ),
    })
  }
  meta.vodUrls.forEach((href, index) => {
    chips.push({
      key: `vod-${index}`,
      node: (
        <a className="match-meta-chip match-meta-chip--link" href={href} target="_blank" rel="noreferrer">
          {t("edition.matchVod")}{meta.vodUrls.length > 1 ? ` ${index + 1}` : ""}
        </a>
      ),
    })
  })
  if (chips.length === 0) return null
  return (
    <div className="match-meta-chips">
      {chips.map((chip) => (
        <span key={chip.key}>{chip.node}</span>
      ))}
    </div>
  )
}
