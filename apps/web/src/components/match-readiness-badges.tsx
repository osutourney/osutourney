"use client"

import { Badge } from "@osutourney/ui"
import {
  matchReadiness,
  type MatchReadinessInput,
  type MatchReadinessNotice,
} from '@osutourney/contracts/match-meta';
import { useSiteI18n } from "@/features/i18n/use-site-i18n"

const TONE: Record<MatchReadinessNotice["severity"], string> = {
  info: "status-chip__info",
  warning: "status-chip__warning",
  success: "status-chip__success",
}

/** Preparation notices of a match (missing referee / mp link / VOD, countdown, ongoing, finished). */
export function MatchReadinessBadges({
  input,
  omit = [],
}: {
  input: Omit<MatchReadinessInput, "now">
  /** Notices the card already says in another way. */
  omit?: MatchReadinessNotice["code"][]
}) {
  const { t } = useSiteI18n()
  const notices = matchReadiness({ ...input, now: new Date() }).filter((notice) => !omit.includes(notice.code))
  if (notices.length === 0) return null
  return (
    <span className="match-readiness">
      {notices.map((notice) => (
        <Badge key={notice.code} variant="outline" className={TONE[notice.severity]}>
          {t(`dashboard:matches.readiness.${notice.code}`, { minutes: formatMinutes(notice.minutes) })}
        </Badge>
      ))}
    </span>
  )
}

function formatMinutes(total: number | undefined): string {
  if (total === undefined) return ""
  if (total < 60) return `${total}m`
  const hours = Math.floor(total / 60)
  if (hours < 48) return `${hours}h ${total % 60}m`
  return `${Math.floor(hours / 24)}d`
}
