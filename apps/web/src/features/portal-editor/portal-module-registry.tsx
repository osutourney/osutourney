"use client"

import type {
  EditionPortalDto,
  PortalBlockDto,
  PortalPageDto,
} from "@osutourney/contracts"
import {
  PortalPageRenderer,
  type PortalModuleRenderContext,
} from "@osutourney/portal"
import { Button, Panel, Stack, Stat, Text } from "@osutourney/ui"
import { useQuery } from "@tanstack/react-query"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useMemo, type ReactNode } from "react"
import { LiveScoreStrip } from "@/components/site/live-score-strip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  getSiteCompetition,
  getSiteStatsMvp,
  listSiteEditionTeams,
  type SiteMvpRound,
  type SiteStatsRound,
} from "@/features/site/api"
import { asRows } from "@/features/site/portal-data"
import {
  editionModules,
  isPortalRouteEnabled,
} from "@/lib/edition-portal-theme"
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

const PublicCompetitionList = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/public-competition-list").then(
    (module) => module.PublicCompetitionList,
  ),
)
const EditionStandingsClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/standings/standings-client").then(
    (module) => module.EditionStandingsClient,
  ),
)
const PublicBracketsClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/brackets/brackets-client").then(
    (module) => module.PublicBracketsClient,
  ),
)
const PortalRoundsClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/rounds/rounds-client").then(
    (module) => module.PortalRoundsClient,
  ),
)
const EditionStatsClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/stats/stats-client").then(
    (module) => module.EditionStatsClient,
  ),
)
const FreeAgentsClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/free-agents/free-agents-client").then(
    (module) => module.FreeAgentsClient,
  ),
)
const EditionRegisterClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/register/register-client").then(
    (module) => module.EditionRegisterClient,
  ),
)
const EditionScreeningClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/screening/screening-client").then(
    (module) => module.EditionScreeningClient,
  ),
)
const EditionMyTeamClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/my-team/my-team-client").then(
    (module) => module.EditionMyTeamClient,
  ),
)
const PublicMatchDetailClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/matches/[match_id]/match-detail-client").then(
    (module) => module.PublicMatchDetailClient,
  ),
)
const PortalMappoolDetailClient = dynamic(() =>
  import("@/app/[lng]/tournaments/[tournament_id]/editions/[edition_id]/mappools/[mappool_id]/mappool-detail-client").then(
    (module) => module.PortalMappoolDetailClient,
  ),
)
const TournamentEditionGrid = dynamic(() =>
  import("@/features/site/tournament-edition-grid").then(
    (module) => module.TournamentEditionGrid,
  ),
)
const PortalGroupsClient = dynamic(() =>
  import("@/features/site/edition-portal-groups").then((module) => module.PortalGroupsClient),
)
const PortalTeamsClient = dynamic(() =>
  import("@/features/site/edition-portal-modules").then((module) => module.PortalTeamsClient),
)
const PortalPlayersClient = dynamic(() =>
  import("@/features/site/edition-portal-modules").then((module) => module.PortalPlayersClient),
)
const PortalStaffClient = dynamic(() =>
  import("@/features/site/edition-portal-modules").then((module) => module.PortalStaffClient),
)
const PortalMappoolsClient = dynamic(() =>
  import("@/features/site/edition-portal-modules").then((module) => module.PortalMappoolsClient),
)
const PortalEntityDetail = dynamic(() =>
  import("@/features/site/portal-entity-detail").then((module) => module.PortalEntityDetail),
)

type PortalModuleType = Extract<PortalBlockDto["type"], `module_${string}`>
type PortalSystemKey = NonNullable<PortalPageDto["systemKey"]>

export type PortalModuleProps = {
  mode?: "public" | "editor"
  lng: string
  tournamentId: string
  editionId: string
  systemKey?: PortalSystemKey
  preview?: boolean
  initialEdition?: Record<string, unknown> | null
  initialRows?: unknown
  initialRounds?: unknown
  initialMappools?: unknown
  initialOverview?: Record<string, unknown> | null
  initialLeaderboard?: unknown
  initialPicks?: unknown
  initialMvp?: import("@/features/site/api").SiteStatsMvp | null
  initialItems?: unknown
  initialEntity?: Record<string, unknown> | null
  initialTeamScores?: unknown[] | null
  initialMapScores?: unknown[] | null
  initialBeatmaps?: unknown
  initialTournament?: Record<string, unknown> | null
  initialEditions?: unknown[] | null
  entityId?: string
  overrides?: Partial<Record<PortalModuleType, ReactNode>>
}

export function findPortalSystemPage(
  portal: EditionPortalDto | null | undefined,
  systemKey: PortalSystemKey,
): PortalPageDto | null {
  return portal?.pages?.find(
    (page) => page.kind === "system" && page.systemKey === systemKey,
  ) ?? null
}

function EditionOverviewModule({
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
    { key: "rounds", label: t("edition.rounds"), path: `${base}/rounds` },
    { key: "mappools", label: t("dashboard:nav.mappools"), path: `${base}/mappools` },
    { key: "standings", label: t("edition.standings"), path: `${base}/standings` },
    { key: "stats", label: t("edition.stats"), path: `${base}/stats` },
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

  return (
    <Panel variant="glass" className="edition-overview">
      <Panel.Body>
        <Stack spacing="loose">
          <div className="edition-overview__kpis">
            <Stat label={t("edition.teams")} value={teams.isLoading ? "…" : String(teamCount)} />
            <Stat
              label={t("edition.matches")}
              value={matches.isLoading && isPortalRouteEnabled("matches", modules) ? "…" : String(matchCount)}
            />
            <Stat label={t("edition.format")} value={formatHint || "—"} />
          </div>
          <div className="edition-overview__grid">
            <Stat size="sm" label={t("edition.registrationOpens")} value={when(dates.registrationOpensAt)} />
            <Stat size="sm" label={t("edition.registrationCloses")} value={when(dates.registrationClosesAt)} />
            <Stat size="sm" label={t("edition.startsAt")} value={when(dates.startsAt)} />
            <Stat
              size="sm"
              label={t("edition.teamFormation")}
              value={formation === "players"
                ? t("edition.teamFormationPlayers")
                : t("edition.teamFormationStaff")}
            />
          </div>
          <div className="edition-overview__actions">
            {isRegistrationOpen(edition) ? (
              <Button render={<Link href={href(`${base}/register`)} />}>
                {t("edition.registerCta")}
              </Button>
            ) : (
              <Text muted>{t("edition.registrationClosed")}</Text>
            )}
            <div className="edition-overview__modules">
              {quickLinks.map((link) => (
                <Link
                  key={link.key}
                  href={href(link.path)}
                  className="edition-overview__module"
                >
                  <span className="edition-overview__module-title">{link.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </Stack>
      </Panel.Body>
    </Panel>
  )
}

function EditionMvpModule({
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

export function renderPortalModule(
  { block, t }: PortalModuleRenderContext,
  props: PortalModuleProps,
): ReactNode {
  const type = block.type as PortalModuleType
  if (props.mode === "editor") {
    return (
      <Panel variant="glass" tight>
        <Panel.Body>
          <Text muted>{t?.(`dashboard:portal.blockTypes.${type}`) ?? type}</Text>
        </Panel.Body>
      </Panel>
    )
  }

  if (props.overrides?.[type] !== undefined) return props.overrides[type]

  const { lng, tournamentId, editionId, initialEdition } = props
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  switch (type) {
    case "module_overview":
      return initialEdition ? (
        <EditionOverviewModule
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          edition={initialEdition}
          preview={props.preview === true}
        />
      ) : null
    case "module_live_matches":
      return <LiveScoreStrip lng={lng} editionId={editionId} baseHref={base} />
    case "module_mvp":
      if (
        initialEdition &&
        !isPortalRouteEnabled("stats", editionModules(initialEdition))
      ) return null
      return (
        <EditionMvpModule
          lng={lng}
          editionId={editionId}
          base={base}
          preview={props.preview === true}
        />
      )
    case "module_schedule":
      return (
        <PublicCompetitionList
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          resource="matches"
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_standings":
      return <EditionStandingsClient initialEdition={initialEdition} />
    case "module_brackets":
      return (
        <PublicBracketsClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRounds={Array.isArray(props.initialRounds) ? props.initialRounds : null}
        />
      )
    case "module_groups":
      return (
        <PortalGroupsClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialTeams={Array.isArray(props.initialRows) ? props.initialRows : null}
        />
      )
    case "module_teams":
      return (
        <PortalTeamsClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_players":
      return (
        <PortalPlayersClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_staff":
      return (
        <PortalStaffClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_mappools":
      return (
        <PortalMappoolsClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_rounds":
      return (
        <PortalRoundsClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
          initialRounds={props.initialRounds}
          initialMappools={props.initialMappools}
        />
      )
    case "module_lobbies":
      return (
        <PublicCompetitionList
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          resource="lobbies"
          initialEdition={initialEdition}
          initialRows={props.initialRows}
        />
      )
    case "module_stats":
      return (
        <EditionStatsClient
          editionId={editionId}
          initialRounds={props.initialRounds as SiteStatsRound[] | null | undefined}
          initialOverview={props.initialOverview}
          initialLeaderboard={props.initialLeaderboard}
          initialPicks={props.initialPicks}
          initialMvp={props.initialMvp}
        />
      )
    case "module_free_agents":
      return <FreeAgentsClient editionId={editionId} initialItems={props.initialItems} />
    case "module_register":
      return (
        <EditionRegisterClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
        />
      )
    case "module_screening":
      return (
        <EditionScreeningClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          editionName={String(initialEdition?.name ?? "")}
        />
      )
    case "module_my_team":
      return (
        <EditionMyTeamClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          initialEdition={initialEdition}
        />
      )
    case "module_team_detail":
    case "module_player_detail":
      return props.entityId ? (
        <PortalEntityDetail
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          kind={type === "module_team_detail" ? "team" : "player"}
          entityId={props.entityId}
          initial={props.initialEntity}
        />
      ) : null
    case "module_match_detail":
      return props.entityId ? (
        <PublicMatchDetailClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          matchId={props.entityId}
          initialMatch={props.initialEntity}
          initialTeamScores={props.initialTeamScores}
          initialMapScores={props.initialMapScores}
        />
      ) : null
    case "module_mappool_detail":
      return props.entityId ? (
        <PortalMappoolDetailClient
          lng={lng}
          tournamentId={tournamentId}
          editionId={editionId}
          mappoolId={props.entityId}
          initialEdition={initialEdition}
          initialPool={props.initialEntity}
          initialBeatmaps={props.initialBeatmaps}
        />
      ) : null
    case "module_edition_grid":
      return (
        <TournamentEditionGrid
          lng={lng}
          tournamentId={tournamentId}
          initialTournament={props.initialTournament}
          initialEditions={props.initialEditions}
          showHero={false}
        />
      )
    default:
      return null
  }
}

function hasModule(blocks: PortalBlockDto[], type: PortalModuleType): boolean {
  return blocks.some((block) =>
    block.type === type || (block.children ? hasModule(block.children, type) : false),
  )
}

const SYSTEM_MODULES: Partial<Record<PortalSystemKey, PortalModuleType>> = {
  schedule: "module_schedule",
  matches: "module_schedule",
  standings: "module_standings",
  brackets: "module_brackets",
  groups: "module_groups",
  teams: "module_teams",
  team_detail: "module_team_detail",
  players: "module_players",
  player_detail: "module_player_detail",
  staff: "module_staff",
  mappools: "module_mappools",
  mappool_detail: "module_mappool_detail",
  rounds: "module_rounds",
  lobbies: "module_lobbies",
  stats: "module_stats",
  free_agents: "module_free_agents",
  register: "module_register",
  screening: "module_screening",
  my_team: "module_my_team",
  match_detail: "module_match_detail",
}

export function PortalSystemPage({
  portal,
  systemKey,
  moduleProps,
  fallback,
}: {
  portal?: unknown
  systemKey: PortalSystemKey
  moduleProps: Omit<PortalModuleProps, "systemKey" | "overrides">
  fallback: ReactNode
}) {
  const { t } = useSiteI18n(moduleProps.lng)
  const portalDoc = portal as EditionPortalDto | undefined
  const page = findPortalSystemPage(portalDoc, systemKey)
  const expectedType = SYSTEM_MODULES[systemKey]

  if (!page?.published || !expectedType || !hasModule(page.blocks, expectedType)) {
    return fallback
  }

  return (
    <PortalPageRenderer
      page={page}
      components={portalDoc?.components}
      t={t}
      renderModule={(ctx) =>
        renderPortalModule(ctx, {
          ...moduleProps,
          systemKey,
          overrides: { [expectedType]: fallback },
        })
      }
    />
  )
}
