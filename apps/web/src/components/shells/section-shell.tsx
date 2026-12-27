"use client"

import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { IconTrophy } from "@tabler/icons-react"
import { PrefetchLink } from "@/components/prefetch-link"
import { useParams, usePathname } from "next/navigation"
import type { ReactNode } from "react"
import "./shell.css"

/** Product chrome for team sheets — no SiteShell navbar on list routes. */
export function SectionShell({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const { lng } = useParams<{ lng: string }>()
  const pathname = usePathname()
  const { t } = useSiteI18n(lng)
  const homeHref = `/${lng}`
  const listHref = `/${lng}/sheets`
  const detailShell =
    pathname.startsWith(`${listHref}/`) &&
    pathname !== listHref &&
    !pathname.startsWith(`${listHref}/invites`) &&
    !pathname.startsWith(`${listHref}/workspace-invites`)

  return (
    <div
      className={[
        "section-shell",
        detailShell ? "section-shell--flush" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {detailShell ? null : (
        <header className="section-shell__bar">
          <PrefetchLink href={homeHref} className="section-shell__brand" aria-label={t("common:brand")}>
            <IconTrophy className="icon section-shell__brand-icon" />
            <span className="section-shell__brand-text">{t("common:brand")}</span>
          </PrefetchLink>
          <span className="section-shell__sep">/</span>
          <PrefetchLink href={`/${lng}/my-teams`} className="section-shell__crumb">
            {t("nav.myTeams")}
          </PrefetchLink>
        </header>
      )}
      <div className="section-shell__body">{children}</div>
    </div>
  )
}