"use client"

import { Button, FactChip, Panel, Text } from "@osutourney/ui"
import {
  IconArrowRight,
  IconChartBar,
  IconDoorEnter,
  IconListNumbers,
  IconLock,
  IconMap2,
  IconPlayerPlay,
  IconSwords,
  IconTrophy,
  IconUsersGroup,
} from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  getSiteCompetition,
  getSiteStatsMvp,
  listSiteEditionTeams,
  type SiteMvpRound,
} from "@/features/site/api"
import { asRows } from "@/features/site/portal-data"
import { editionModules, isPortalRouteEnabled } from "@/lib/edition-portal-theme"
import {
  editionDates,
  editionTeamFormation,
  editionTeamSize,
  isRegistrationOpen,
} from "@/lib/edition-registration"
import { formatAccuracy } from "@/lib/format-accuracy"
import { formatDateTime } from "@/lib/format-date"
import { asRecord } from "@/lib/format-record"
import { withPortalPreview } from "@/lib/portal-preview"
import { resolveTournamentTimezone } from "@/lib/tournament-timezone"
import "@/components/shells/portal-modules.css"

/** Static home sections: edition summary (dates, counts, quick links) and the latest MVP strip. */
export function EditionOverviewModule({
  lng,
  tournamentId,
  editionId,
  edition,
  preview,
}: {
  lng: string
  tournamentId: string
  editionId: string
  edition: Record<string, unknown>
  preview: boolean
}) {
  const { t } = useSiteI18n(lng)
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  const href = (path: string) => withPortalPreview(path, preview)
  const dates = editionDates(edition)
  const timeZone = resolveTournamentTimezone(undefined, asRecord(edition.settings))
  const when = (value: string | null) =>
    value ? formatDateTime(value, { locale: lng, timeZone }) : t("edition.dateTbd")
  const modules = editionModules(edition)
  const teamSize = editionTeamSize(edition)
  const formation = editionTeamFormation(edition)
  const gamemode = typeof edition.gamemode === "string" ? edition.gamemode : null
  const formatHint = [
    teamSize ? `${teamSize}v${teamSize}` : null,
    gamemode ? gamemode.toUpperCase() : null,
  ].filter(Boolean).join(" · ")
  const quickLinks = [
    { key: "rounds", icon: <IconListNumbers size={22} />, label: t("edition.rounds"), path: `${base}/rounds` },
    { key: "mappools", icon: <IconMap2 size={22} />, label: t("dashboard:nav.mappools"), path: `${base}/mappools` },
    { key: "standings", icon: <IconTrophy size={22} />, label: t("edition.standings"), path: `${base}/standings` },
    { key: "stats", icon: <IconChartBar size={22} />, label: t("edition.stats"), path: `${base}/stats` },
  ].filter((link) => isPortalRouteEnabled(link.key, modules))
  const teams = useQuery({
    queryKey: ["site-teams", editionId],
    queryFn: () => listSiteEditionTeams(editionId),
  })
  const matches = useQuery({
    queryKey: ["site-matches", editionId],
    queryFn: () => getSiteCompetition(editionId, "matches"),
    enabled: isPortalRouteEnabled("matches", modules),
  })
  const teamCount = asRows(teams.data).length
  const matchCount = asRows(matches.data).length

  const timeline = [
    { key: "opens", icon: <IconDoorEnter size={18} />, label: t("edition.registrationOpens"), value: when(dates.registrationOpensAt) },
    { key: "closes", icon: <IconLock size={18} />, label: t("edition.registrationCloses"), value: when(dates.registrationClosesAt) },
    { key: "starts", icon: <IconPlayerPlay size={18} />, label: t("edition.startsAt"), value: when(dates.startsAt) },
  ]

  return (
    <section className="edition-overview">
      <dl className="edition-overview__kpis">
        <div className="edition-overview__kpi">
          <IconUsersGroup size={22} aria-hidden />
          <dd>{teams.isLoading ? "…" : teamCount}</dd>
          <dt>{t("edition.teams")}</dt>
        </div>
        <div className="edition-overview__kpi">
          <IconSwords size={22} aria-hidden />
          <dd>
            {matches.isLoading && isPortalRouteEnabled("matches", modules) ? "…" : matchCount}
          </dd>
          <dt>{t("edition.matches")}</dt>
        </div>
        <div className="edition-overview__kpi">
          <IconTrophy size={22} aria-hidden />
          <dd>{formatHint || "—"}</dd>
          <dt>{t("edition.format")}</dt>
        </div>
      </dl>

      <ol className="edition-overview__timeline">
        {timeline.map((step) => (
          <li key={step.key} className="edition-overview__step">
            <span className="edition-overview__step-dot" aria-hidden>
              {step.icon}
            </span>
            <span className="edition-overview__step-label">{step.label}</span>
            <time className="edition-overview__step-value">{step.value}</time>
          </li>
        ))}
      </ol>

      <div className="edition-overview__actions">
        {isRegistrationOpen(edition) ? (
          <Button size="lg" render={<Link href={href(`${base}/register`)} />}>
            {t("edition.registerCta")}
            <IconArrowRight size={18} aria-hidden />
          </Button>
        ) : (
          <span className="edition-overview__closed">
            <IconLock size={16} aria-hidden />
            {t("edition.registrationClosed")}
          </span>
        )}
        <FactChip>
          {formation === "players"
            ? t("edition.teamFormationPlayers")
            : t("edition.teamFormationStaff")}
        </FactChip>
      </div>

      <nav className="edition-overview__modules" aria-label={t("edition.quickLinks")}>
        {quickLinks.map((link) => (
          <Link key={link.key} href={href(link.path)} className="edition-overview__module">
            <span className="edition-overview__module-icon" aria-hidden>
              {link.icon}
            </span>
            <span className="edition-overview__module-title">{link.label}</span>
          </Link>
        ))}
      </nav>
    </section>
  )
}

export function EditionMvpModule({
  lng,
  editionId,
  base,
  preview,
}: {
  lng: string
  editionId: string
  base: string
  preview: boolean
}) {
  const { t } = useSiteI18n(lng)
  const mvp = useQuery({
    queryKey: ["site-mvp", editionId],
    queryFn: () => getSiteStatsMvp(editionId),
  })
  const round = useMemo<SiteMvpRound | null>(() => {
    const rounds = Array.isArray(mvp.data?.rounds) ? mvp.data.rounds : []
    const withPlays = rounds.filter((row) => row.standings.length > 0)
    if (withPlays.length === 0) return null
    return withPlays.reduce((best, row) =>
      (row.round_index ?? 0) >= (best.round_index ?? 0) ? row : best,
    )
  }, [mvp.data])

  if (!round) return null

  return (
    <Panel variant="glass" className="mvp-strip">
      <Panel.Header>
        <div className="mvp-strip__header">
          <Text style={{ fontWeight: 600 }}>
            {t("edition.mvpTitle", { round: round.round_name ?? t("common.round") })}
          </Text>
          <Button
            size="sm"
            variant="ghost"
            render={<Link href={withPortalPreview(`${base}/stats?tab=mvp&round=${round.round_id}`, preview)} />}
          >
            {t("edition.mvpViewAll")}
          </Button>
        </div>
      </Panel.Header>
      <Panel.Body>
        <ol className="mvp-strip__list">
          {round.standings.map((row) => (
            <li
              key={String(row.player_id)}
              className={row.rank === 1 ? "mvp-strip__item mvp-strip__item--top" : "mvp-strip__item"}
            >
              <span className="mvp-strip__rank">#{row.rank}</span>
              <span className="mvp-strip__who">
                <span className="mvp-strip__name">
                  {row.username ?? `#${String(row.player_id)}`}
                </span>
                {row.team_name ? <span className="mvp-strip__team">{row.team_name}</span> : null}
              </span>
              <span className="mvp-strip__score">
                {Math.round(row.avgScore).toLocaleString(lng)}
                {row.accuracy != null ? (
                  <span className="mvp-strip__acc"> · {formatAccuracy(row.accuracy)}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      </Panel.Body>
    </Panel>
  )
}

