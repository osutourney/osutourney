"use client"

import { Heading, Stack, Text } from "@osutourney/ui"
import Link from "next/link"
import { useMemo } from "react"
import { FlashScore } from "@/components/site/live-score-strip"
import { StatusChip } from "@/components/status-chip"
import { labelOf } from "@/components/resource-list"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { groupByDate, UNSCHEDULED } from "@/lib/group-by-date"
import { formatInTimezone } from "@/lib/tournament-timezone"
import { rowUserCountry } from "@/components/entity-row-fields"
import {
  formatPortalDate,
  idOf,
  indexById,
  matchDisplayMeta,
  matchPhase,
  matchScores,
  matchTime,
  matchTimestamp,
  teamLogo,
  teamName,
  type MatchPhase,
  type PortalRow,
} from "./portal-data"
import { MatchMetaChips } from "./match-meta-chips"
import { PortalTeamMark } from "./portal-team-mark"
import "@/components/list-row.css"
import "./portal-cards.css"

function PortalMatchRow({
  lng,
  match,
  teams,
  rounds,
  editionSettings,
  href,
  timeZone = "UTC",
}: {
  lng: string
  match: PortalRow
  teams: Map<string, PortalRow>
  rounds?: Map<string, PortalRow>
  editionSettings?: unknown
  href: string | null
  timeZone?: string
}) {
  const { t } = useSiteI18n(lng)
  const homeId = idOf(match.home_team_id)
  const awayId = idOf(match.away_team_id)
  const winnerId = idOf(match.winner_team_id)
  const home = homeId ? teams.get(homeId) : undefined
  const away = awayId ? teams.get(awayId) : undefined
  const scores = matchScores(match)
  const time = matchTime(match)
  const roundId = idOf(match.round_id)
  const roundRow = roundId ? rounds?.get(roundId) : undefined
  const roundLabel = roundRow ? labelOf(roundRow, "") || null : null
  const meta = matchDisplayMeta(match, {
    roundSettings: roundRow?.settings,
    editionSettings,
  })
  const fallbackTitle = labelOf(match, t("common.match"))
  const hasSides = Boolean(homeId || awayId)
  const phase = matchPhase(match)
  const watchHref = meta.streamUrl ?? href

  return (
    <article className="list-row portal-match-row">
      <div className="portal-match-row__top">
        <time dateTime={time ?? undefined} suppressHydrationWarning>
          {time
            ? formatInTimezone(time, timeZone, { timeStyle: "short" }, lng)
            : t("edition.scheduleTimeTbd")}
        </time>
        {match.status ? <StatusChip kind="match" status={String(match.status)} /> : null}
      </div>

      {hasSides ? (
        <div className="portal-match-row__sides">
          <div className="portal-match-row__side">
            <span className="portal-match-row__side-tag">{t("edition.sideRed")}</span>
            {homeId ? (
              <PortalTeamMark
                name={teamName(home, homeId)}
                logo={teamLogo(home)}
                country={home ? rowUserCountry(home) : null}
                winner={Boolean(winnerId) && winnerId === homeId}
              />
            ) : (
              <PortalTeamMark name={t("edition.scheduleTbd")} muted />
            )}
          </div>
          <span className="portal-match-row__score">
            {scores.home != null || scores.away != null ? (
              <>
                <FlashScore value={scores.home} />
                <span className="portal-match-row__sep" aria-hidden>
                  –
                </span>
                <FlashScore value={scores.away} />
              </>
            ) : (
              <span className="portal-match-row__sep">vs</span>
            )}
          </span>
          <div className="portal-match-row__side portal-match-row__side--away">
            <span className="portal-match-row__side-tag">{t("edition.sideBlue")}</span>
            {awayId ? (
              <PortalTeamMark
                name={teamName(away, awayId)}
                logo={teamLogo(away)}
                country={away ? rowUserCountry(away) : null}
                winner={Boolean(winnerId) && winnerId === awayId}
              />
            ) : (
              <PortalTeamMark name={t("edition.scheduleTbd")} muted />
            )}
          </div>
        </div>
      ) : (
        <Text>{fallbackTitle}</Text>
      )}

      <MatchMetaChips lng={lng} meta={meta} roundLabel={roundLabel || null} />

      <div className="portal-match-row__footer">
        <span>
          {time ? (
            <span className="portal-match-row__full-when">{formatPortalDate(lng, time, timeZone)}</span>
          ) : null}
        </span>
        {watchHref ? (
          <Link
            className={
              phase === "live" && meta.streamUrl
                ? "portal-match-row__link portal-match-row__link--watch"
                : "portal-match-row__link"
            }
            href={watchHref}
            {...(meta.streamUrl && watchHref === meta.streamUrl
              ? { target: "_blank", rel: "noreferrer" }
              : {})}
          >
            {phase === "live" && meta.streamUrl ? t("edition.matchWatch") : t("edition.matchDetails")}
          </Link>
        ) : null}
      </div>
    </article>
  )
}

const SECTION_ORDER: MatchPhase[] = ["live", "upcoming", "played"]

function compareByTime(direction: 1 | -1) {
  return (a: PortalRow, b: PortalRow) => {
    const ta = matchTimestamp(a)
    const tb = matchTimestamp(b)
    if (ta == null && tb == null) return 0
    if (ta == null) return 1
    if (tb == null) return -1
    return (ta - tb) * direction
  }
}

/** Match rows grouped into live / upcoming / played, then by calendar day. */
export function PortalMatchSchedule({
  lng,
  baseHref,
  matches,
  teams,
  rounds,
  editionSettings,
  timeZone = "UTC",
}: {
  lng: string
  baseHref: string
  matches: PortalRow[]
  teams: PortalRow[]
  rounds?: PortalRow[]
  editionSettings?: unknown
  /** Tournament/edition IANA timezone — not the viewer’s locale zone. */
  timeZone?: string
}) {
  const { t } = useSiteI18n(lng)
  const teamIndex = useMemo(() => indexById(teams), [teams])
  const roundIndex = useMemo(() => indexById(rounds ?? []), [rounds])

  const sections = useMemo(() => {
    const buckets: Record<MatchPhase, PortalRow[]> = { live: [], upcoming: [], played: [] }
    for (const match of matches) buckets[matchPhase(match)].push(match)
    buckets.live.sort(compareByTime(1))
    buckets.upcoming.sort(compareByTime(1))
    buckets.played.sort(compareByTime(-1))
    return buckets
  }, [matches])

  const titles: Record<MatchPhase, string> = {
    live: t("edition.scheduleLive"),
    upcoming: t("edition.scheduleUpcoming"),
    played: t("edition.schedulePlayed"),
  }

  const dayLabel = (date: Date | null) =>
    date
      ? formatInTimezone(date, timeZone, { dateStyle: "full" }, lng)
      : t("edition.scheduleTimeTbd")

  return (
    <Stack spacing="loose">
      {SECTION_ORDER.map((phase) => {
        const list = sections[phase]
        if (list.length === 0) return null
        const dayGroups = groupByDate(list, (match) => matchTime(match), timeZone)
        // Played: newest day first
        const ordered = phase === "played" ? [...dayGroups].reverse() : dayGroups
        return (
          <section key={phase} className="portal-schedule__section">
            <div className="portal-schedule__heading">
              <Heading level={3}>{titles[phase]}</Heading>
              <span className="portal-schedule__count">{list.length}</span>
            </div>
            <div className="portal-schedule__days">
              {ordered.map((group) => (
                <section key={group.key} className="list-group">
                  <Text className="list-group__title" style={{ fontWeight: 600 }}>
                    {group.key === UNSCHEDULED ? dayLabel(null) : dayLabel(group.date)}
                  </Text>
                  <div className="list-stack">
                    {group.rows.map((match, index) => {
                      const id = idOf(match.id)
                      return (
                        <PortalMatchRow
                          key={id || index}
                          lng={lng}
                          match={match}
                          teams={teamIndex}
                          rounds={roundIndex}
                          editionSettings={editionSettings}
                          href={id ? `${baseHref}/matches/${id}` : null}
                          timeZone={timeZone}
                        />
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        )
      })}
    </Stack>
  )
}
