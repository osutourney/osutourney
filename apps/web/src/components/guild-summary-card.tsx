"use client"

import { Button, cn } from "@osutourney/ui"
import Link from "next/link"
import type { ReactNode } from "react"
import "./guild-summary-card.css"

export function GuildSummaryCard({
  name,
  iconUrl,
  botReady,
  href,
  onInvite,
  openLabel,
  inviteLabel,
  className,
  footer,
}: {
  name: string
  iconUrl?: string | null
  botReady: boolean
  href: string
  onInvite?: () => void
  openLabel: string
  inviteLabel: string
  className?: string
  footer?: ReactNode
}) {
  const initials = name.slice(0, 2).toUpperCase()
  const cover = typeof iconUrl === "string" && iconUrl.trim() ? iconUrl.trim() : null

  return (
    <article className={cn("guild-summary-card", className)}>
      <div className="guild-summary-card__art">
        <div className="cover-zoom">
          {cover ? (
            <img src={cover} alt="" className="guild-summary-card__art-image" loading="lazy" />
          ) : (
            <div className="guild-summary-card__art-fallback" />
          )}
          <div className="guild-summary-card__art-shade" />
        </div>
      </div>

      <div className="guild-summary-card__identity">
        {cover ? (
          <img src={cover} alt="" className="guild-summary-card__icon" />
        ) : (
          <span className="guild-summary-card__icon guild-summary-card__icon--fallback">
            {initials}
          </span>
        )}
        <p className="guild-summary-card__name">{name}</p>
      </div>

      <div className="guild-summary-card__body">
        <div className="guild-summary-card__actions">
          {botReady ? (
            <Button render={<Link href={href} />}>{openLabel}</Button>
          ) : (
            <Button variant="outline" onClick={onInvite}>
              {inviteLabel}
            </Button>
          )}
        </div>
      </div>
      {footer ? <div className="guild-summary-card__footer">{footer}</div> : null}
    </article>
  )
}
