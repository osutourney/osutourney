"use client"

import { cn, Heading, Panel } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { getSiteCompetition, listSiteEditionTeams } from "@/features/site/api"
import {
  asRows,
  idOf,
  indexById,
  matchDisplayMeta,
  matchPhase,
  matchScores,
  teamLogo,
  teamName,
  type PortalRow,
} from "@/features/site/portal-data"
import { MatchMetaChips } from "@/features/site/match-meta-chips"
import { PortalTeamMark } from "@/features/site/portal-team-mark"
import "@/features/site/portal-cards.css"
import "./live-score-strip.css"

const FLASH_MS = 1800

/**
 * Score number that briefly highlights when its value changes after the first render
 * (live updates from realtime-invalidated queries). The first value never flashes.
 */
export function FlashScore({
  value,
  className,
}: {
  value: number | null
  className?: string
}) {
  const previous = useRef(value)
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    if (previous.current === value) return
    const hadValue = previous.current != null && value != null
    previous.current = value
    if (!hadValue) return
    setFlash(true)
    const timer = window.setTimeout(() => setFlash(false), FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [value])

  return (
    <span className={cn(className, flash && "score-flash")}>{value != null ? value : "–"}</span>
  )
}

/**
 * "Live now" strip: ongoing / in_progress / lobby_open matches with the home–away score
 * from `match.result`. Hidden when nothing is live. Subscribes to the edition room so
 * scores update without a reload.
 */
export function LiveScoreStrip({
  lng,
  editionId,
  baseHref,
  initialMatches,
}: {
  lng: string
  editionId: string
  /** Edition portal base path (`/lng/tournaments/:id/editions/:id`). */
  baseHref: string
  initialMatches?: unknown[] | null
}) {
  const { t } = useSiteI18n(lng)
  useEditionRealtime(
    editionId,
    ["site-matches", "site-stats", "site-rounds", "site-mvp"],
    ["match", "lobby", "round"],
  )

  const matchesQuery = useQuery({
    queryKey: ["site-matches", editionId],
    queryFn: () => getSiteCompetition(editionId, "matches"),
    initialData: initialMatches ?? undefined,
  })
  const teamsQuery = useQuery({
    queryKey: ["site-teams", editionId],
    queryFn: () => listSiteEditionTeams(editionId),
  })

  const teams = useMemo(() => indexById(asRows(teamsQuery.data)), [teamsQuery.data])
  const live = useMemo(
    () => asRows(matchesQuery.data).filter((match) => matchPhase(match) === "live"),
    [matchesQuery.data],
  )

  if (live.length === 0) return null

  const side = (teamId: string) => {
    if (!teamId) return <PortalTeamMark name={t("edition.scheduleTbd")} muted />
    const team: PortalRow | undefined = teams.get(teamId)
    return <PortalTeamMark name={teamName(team, teamId)} logo={teamLogo(team)} />
  }

  return (
    <section className="live-score-strip" aria-live="polite">
      <div className="live-score-strip__header">
        <span className="live-score-strip__dot" aria-hidden />
        <Heading level={3}>{t("edition.liveNow")}</Heading>
        <span className="live-score-strip__count">{live.length}</span>
      </div>
      <div className="live-score-strip__list">
        {live.map((match, index) => {
          const id = idOf(match.id)
          const scores = matchScores(match)
          const meta = matchDisplayMeta(match)
          const watchHref = meta.streamUrl ?? (id ? `${baseHref}/matches/${id}` : null)
          return (
            <Panel
              key={id || index}
              className="live-score-strip__match"
              variant="glass"
              tight
            >
              <Panel.Body>
                <div className="live-score-strip__row">
                  <span className="live-score-strip__team">
                    <span className="portal-match-row__side-tag">{t("edition.sideRed")}</span>
                    {side(idOf(match.home_team_id))}
                  </span>
                  <span className="live-score-strip__score">
                    <FlashScore value={scores.home} className="live-score-strip__num" />
                    <span className="live-score-strip__sep" aria-hidden>
                      –
                    </span>
                    <FlashScore value={scores.away} className="live-score-strip__num" />
                  </span>
                  <span className="live-score-strip__team live-score-strip__team--away">
                    <span className="portal-match-row__side-tag">{t("edition.sideBlue")}</span>
                    {side(idOf(match.away_team_id))}
                  </span>
                </div>
                <MatchMetaChips lng={lng} meta={meta} />
                <div className="live-score-strip__meta">
                  <span className="live-score-strip__label">
                    {meta.eventLabel || labelOf(match, t("common.match"))}
                  </span>
                  {match.status ? <StatusChip kind="match" status={String(match.status)} /> : null}
                  {watchHref ? (
                    <Link
                      className="live-score-strip__link live-score-strip__link--watch"
                      href={watchHref}
                      {...(meta.streamUrl ? { target: "_blank", rel: "noreferrer" } : {})}
                    >
                      {meta.streamUrl ? t("edition.matchWatch") : t("edition.matchDetails")}
                    </Link>
                  ) : null}
                </div>
              </Panel.Body>
            </Panel>
          )
        })}
      </div>
    </section>
  )
}
