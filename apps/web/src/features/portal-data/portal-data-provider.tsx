"use client"

import {
  PortalDataBridge,
  type PortalDataItem,
} from "@osutourney/portal"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, type ReactNode } from "react"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import { getSitePortalBundle, type SitePortalBundle } from "@/features/site/api"
import { PORTAL_BUNDLE_QUERY_SOURCES } from "@/features/site/portal-bundle-query"
import { usePortalActions } from "@/features/portal-data/use-portal-actions"
import {
  asRows,
  idOf,
  indexById,
  matchPhase,
  matchScores,
  matchTime,
  teamLogo,
  teamName,
  type PortalRow,
} from "@/features/site/portal-data"
import { withPortalPreview } from "@/lib/portal-preview"
import { labelOf } from "@/components/resource-list"

const LIVE_POLL_MS = 8_000

function asItem(id: string, fields: Record<string, unknown>): PortalDataItem {
  return { id, ...fields }
}

export function PortalDataProvider({
  editionId,
  tournamentId,
  lng,
  preview,
  enableLive = true,
  initialBundle,
  children,
}: {
  editionId: string
  tournamentId: string
  lng: string
  preview?: boolean
  enableLive?: boolean
  initialBundle?: SitePortalBundle | Record<string, unknown> | null
  children: ReactNode
}) {
  const locale = lng || "es"
  const base = `/${locale}/tournaments/${tournamentId}/editions/${editionId}`
  const isPreview = Boolean(preview)
  const qc = useQueryClient()
  const { runAction, actionPending } = usePortalActions({ lng: locale, editionId })

  useEditionRealtime(
    enableLive ? editionId : null,
    ["portal-bundle", "site-matches", "site-rounds", "site-teams", "site-staff"],
    ["match", "lobby", "round"],
  )

  useEffect(() => {
    if (!enableLive || !editionId) return
    const timer = window.setInterval(() => {
      void qc.invalidateQueries({ queryKey: ["portal-bundle", editionId] })
    }, LIVE_POLL_MS)
    return () => window.clearInterval(timer)
  }, [editionId, enableLive, qc])

  const bundle = useQuery({
    queryKey: ["portal-bundle", editionId, PORTAL_BUNDLE_QUERY_SOURCES.join(",")],
    queryFn: () =>
      getSitePortalBundle(editionId, { sources: [...PORTAL_BUNDLE_QUERY_SOURCES] }),
    enabled: Boolean(editionId),
    initialData: initialBundle
      ? (initialBundle as SitePortalBundle)
      : undefined,
  })

  const bag = useMemo(() => {
    const teamRows = asRows(bundle.data?.teams)
    const byTeam = indexById(teamRows)

    const roundItems: PortalDataItem[] = asRows(bundle.data?.rounds).map((row, index) => {
      const id = idOf(row.id) || `round-${index}`
      const startsAt = row.startsAt ?? row.starts_at
      const endsAt = row.endsAt ?? row.ends_at
      return asItem(id, {
        label: String(row.name ?? row.title ?? `Round ${index + 1}`),
        name: String(row.name ?? row.title ?? ""),
        startsAt,
        endsAt,
        status: String(row.status ?? ""),
        href: withPortalPreview(`${base}/rounds`, isPreview),
        division_id: row.division_id ?? row.divisionId,
        scheduledAt: startsAt,
      })
    })

    const matchItems: PortalDataItem[] = asRows(bundle.data?.matches).map((row, index) => {
      const id = idOf(row.id) || `match-${index}`
      const homeId = idOf(row.home_team_id ?? row.homeTeamId)
      const awayId = idOf(row.away_team_id ?? row.awayTeamId)
      const home = byTeam.get(homeId)
      const away = byTeam.get(awayId)
      const scores = matchScores(row)
      const phase = matchPhase(row)
      const when = matchTime(row)
      return asItem(id, {
        label: String(row.name ?? row.title ?? `${teamName(home, homeId)} vs ${teamName(away, awayId)}`),
        homeName: teamName(home, homeId),
        awayName: teamName(away, awayId),
        homeLogoUrl: teamLogo(home),
        awayLogoUrl: teamLogo(away),
        homeScore: scores.home,
        awayScore: scores.away,
        status: String(row.status ?? phase ?? ""),
        phase,
        live: phase === "live",
        when,
        scheduledAt: when,
        href: withPortalPreview(`${base}/matches/${id}`, isPreview),
        division_id: row.division_id ?? row.divisionId,
        round_id: row.round_id ?? row.roundId,
      })
    })

    const teamItems: PortalDataItem[] = teamRows.map((row, index) => {
      const id = idOf(row.id) || `team-${index}`
      return asItem(id, {
        label: labelOf(row),
        name: labelOf(row),
        logoUrl: teamLogo(row),
        href: withPortalPreview(`${base}/teams/${id}`, isPreview),
        division_id: row.division_id ?? row.divisionId,
      })
    })

    const staffItems: PortalDataItem[] = asRows(bundle.data?.staff).map((row, index) => {
      const id = idOf(row.id ?? row.user_id ?? row.userId) || `staff-${index}`
      const roles = Array.isArray(row.roles)
        ? row.roles.map(String)
        : row.role
          ? [String(row.role)]
          : []
      const role = roles[0] ?? ""
      const user = (row.user && typeof row.user === "object"
        ? (row.user as PortalRow)
        : row) as PortalRow
      const name = String(
        user.username ?? user.displayName ?? user.name ?? labelOf(row) ?? id,
      )
      const avatarUrl =
        typeof user.avatarUrl === "string"
          ? user.avatarUrl
          : typeof user.avatar_url === "string"
            ? user.avatar_url
            : null
      return asItem(id, {
        label: name,
        name,
        role,
        roles,
        avatarUrl,
        href: typeof user.osuId === "number" || typeof user.osuId === "string"
          ? `/${locale}/users/${user.osuId}`
          : undefined,
      })
    })

    const refereeItems = staffItems.filter((row) => {
      const roles = Array.isArray(row.roles) ? row.roles.map(String) : [String(row.role ?? "")]
      return roles.some((r) => /ref/i.test(r))
    })

    const lobbyItems: PortalDataItem[] = asRows(
      (bundle.data as SitePortalBundle | undefined)?.lobbies,
    ).map((row, index) => {
      const id = idOf(row.id) || `lobby-${index}`
      const scheduledAt = row.scheduledAt ?? row.scheduled_at ?? row.schedule_at
      return asItem(id, {
        label: String(row.name ?? row.title ?? `Lobby ${index + 1}`),
        name: String(row.name ?? row.title ?? ""),
        status: String(row.status ?? ""),
        scheduledAt,
        when: scheduledAt,
        round_id: row.round_id ?? row.roundId,
        href: withPortalPreview(`${base}/lobbies`, isPreview),
        division_id: row.division_id ?? row.divisionId,
      })
    })

    return {
      rounds: roundItems,
      matches: matchItems,
      matches_live: matchItems.filter((row) => row.live === true),
      teams: teamItems,
      staff: staffItems,
      referees: refereeItems,
      lobbies: lobbyItems,
    } satisfies Record<string, PortalDataItem[]>
  }, [base, bundle.data, isPreview, locale])

  const value = useMemo(
    () => ({
      loading: bundle.isLoading,
      itemsForSource: (source: string) => bag[source as keyof typeof bag] ?? [],
      runAction,
      actionPending,
    }),
    [actionPending, bag, bundle.isLoading, runAction],
  )

  return <PortalDataBridge value={value}>{children}</PortalDataBridge>
}
