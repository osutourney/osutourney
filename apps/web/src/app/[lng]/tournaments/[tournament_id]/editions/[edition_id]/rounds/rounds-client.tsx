"use client"

import { formatBestOfForRound } from "@osutourney/contracts"
import {
  Button,
  EmptyState,
  Heading,
  LoadingState,
  PageHeader,
  Panel,
  Stack,
  Text,
} from "@osutourney/ui"
import { useQueries, useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useMemo } from "react"
import { ListCount } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { labelOf } from "@/components/resource-list"
import { StatusChip } from "@/components/status-chip"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { SlotCountChips } from "@/features/mappool/slot-counts"
import { useEditionRealtime } from "@/features/realtime/use-edition-realtime"
import {
  getSiteCompetition,
  getSiteEdition,
  listSiteEditionMappools,
  listSiteMappoolBeatmaps,
} from "@/features/site/api"
import { asRows, idOf, type PortalRow } from "@/features/site/portal-data"
import { formatDateTime } from "@/lib/format-date"
import { asRecord } from "@/lib/format-record"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { resolveTournamentTimezone } from "@/lib/tournament-timezone"
import "@/components/shells/portal-modules.css"

const FORMAT_KEYS: Record<string, string> = {
  team_match: "dashboard:edition.formatTeamMatch",
  qualifier: "dashboard:edition.formatQualifier",
  play_all: "dashboard:edition.formatRoundRobin",
}

/** The pool bound to a round: the round's `settings.mappool_id`, else a pool pointing at the round. */
function poolForRound(round: PortalRow, pools: PortalRow[]): PortalRow | null {
  const settings = asRecord(round.settings) ?? {}
  const boundId = idOf(settings.mappool_id ?? settings.mappoolId)
  if (boundId) {
    const bound = pools.find((pool) => idOf(pool.id) === boundId)
    if (bound) return bound
  }
  const roundId = idOf(round.id)
  return pools.find((pool) => idOf(pool.round_id ?? pool.roundId) === roundId) ?? null
}

export function PortalRoundsClient({
  lng,
  tournamentId,
  editionId,
  initialEdition,
  initialRounds,
  initialMappools,
}: {
  lng: string
  tournamentId: string
  editionId: string
  initialEdition?: Record<string, unknown> | null
  initialRounds?: unknown
  initialMappools?: unknown
}) {
  const { t } = useSiteI18n(lng)
  const paging = useListPage()
  const base = `/${lng}/tournaments/${tournamentId}/editions/${editionId}`
  useEditionRealtime(editionId, ["site-rounds", "site-mappools"], ["round", "mappool", "beatmap"])

  const edition = useQuery({
    queryKey: ["site-edition", editionId],
    queryFn: () => getSiteEdition(editionId),
    initialData: initialEdition ?? undefined,
  })
  const useInitial = paging.page === 1 && paging.limit === 20 && initialRounds != null
  const roundsQuery = useQuery({
    queryKey: ["site-rounds", editionId, paging.page, paging.limit],
    queryFn: () =>
      getSiteCompetition(editionId, "rounds", withPageParams({}, paging.page, paging.limit)),
    initialData: useInitial ? initialRounds : undefined,
  })
  const page = useMemo(() => asPagedList<PortalRow>(roundsQuery.data, paging.limit), [roundsQuery.data, paging.limit])
  const poolsQuery = useQuery({
    queryKey: ["site-mappools", editionId],
    queryFn: () => listSiteEditionMappools(editionId),
    initialData: initialMappools ?? undefined,
  })

  const rounds = useMemo(
    () =>
      page.items
        .slice()
        .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0)),
    [page.items],
  )
  const pools = useMemo(() => asRows(poolsQuery.data), [poolsQuery.data])

  // Beatmaps arrive embedded on each pool (`includeBeatmaps=1`) — no per-pool N+1.
  const linked = useMemo(() => {
    const byRound = new Map<string, PortalRow>()
    for (const round of rounds) {
      const pool = poolForRound(round, pools)
      if (pool) byRound.set(idOf(round.id), pool)
    }
    return byRound
  }, [rounds, pools])
  const visiblePoolIds = useMemo(
    () => [...new Set([...linked.values()].map((pool) => idOf(pool.id)).filter(Boolean))],
    [linked],
  )
  const beatmapQueries = useQueries({
    queries: visiblePoolIds.map((poolId) => ({
      queryKey: ["site-mappool-beatmaps", poolId],
      queryFn: () => listSiteMappoolBeatmaps(poolId),
    })),
  })
  const beatmapsByPool = useMemo(() => {
    const map = new Map<string, PortalRow[]>()
    visiblePoolIds.forEach((poolId, index) => {
      map.set(poolId, asRows(beatmapQueries[index]?.data))
    })
    return map
  }, [beatmapQueries, visiblePoolIds])

  if (edition.isLoading && !edition.data) {
    return <LoadingState>{t("common.loading")}</LoadingState>
  }

  const editionSettings = asRecord(edition.data?.settings)
  const timeZone = resolveTournamentTimezone(undefined, editionSettings)
  const slotColors = resolveSlotColors(readEditionSettings(edition.data?.settings))
  const when = (value: unknown) =>
    value ? formatDateTime(String(value), { locale: lng, timeZone }) : t("edition.dateTbd")

  return (
    <Stack spacing="loose">
      <PageHeader
        title={t("edition.rounds")}
        description={`${t("edition.roundsDescription")}${edition.data?.name ? ` · ${String(edition.data.name)}` : ""}`}
        actions={
          <Button size="sm" variant="outline" render={<Link href={base} />}>
            {t("edition.portal")}
          </Button>
        }
      />
      {page.meta.total > 0 ? <ListCount shown={rounds.length} total={page.meta.total} /> : null}
      {roundsQuery.isLoading && !roundsQuery.data ? (
        <LoadingState>{t("common.loading")}</LoadingState>
      ) : rounds.length === 0 ? (
        <EmptyState title={t("edition.roundsEmpty")} />
      ) : (
        <div className="portal-rounds__grid">
          {rounds.map((round) => {
            const id = idOf(round.id)
            const settings = asRecord(round.settings) ?? {}
            const formatKey = FORMAT_KEYS[String(settings.format ?? "")]
            const pool = linked.get(id) ?? null
            const poolId = pool ? idOf(pool.id) : ""
            const beatmaps = poolId ? (beatmapsByPool.get(poolId) ?? []) : []
            const status = String(round.status ?? settings.status ?? "")
            const boLabel = formatBestOfForRound(settings, edition.data?.settings)
            return (
              <Panel key={id} variant="glass" className="portal-rounds__card">
                <Panel.Header>
                  <Stack row between full spacing="tight">
                    <Heading level={3}>{labelOf(round)}</Heading>
                    {status ? <StatusChip kind="round" status={status} /> : null}
                  </Stack>
                </Panel.Header>
                <Panel.Body>
                  <Stack spacing="tight">
                    <div className="portal-rounds__meta">
                      <span>
                        {when(round.startsAt ?? round.starts_at)} →{" "}
                        {when(round.endsAt ?? round.ends_at)}
                      </span>
                      {boLabel !== "—" ? (
                        <span>
                          {t("edition.matchBestOf", {
                            n: boLabel.replace(/^BO/i, ""),
                          })}
                        </span>
                      ) : null}
                      {formatKey ? (
                        <span>
                          {t("edition.format")}: {t(formatKey)}
                        </span>
                      ) : null}
                    </div>
                    {pool ? (
                      <Stack spacing="tight">
                        <Text>
                          {t("edition.roundMappool")}:{" "}
                          <Link href={`${base}/mappools/${poolId}`}>{labelOf(pool)}</Link>
                        </Text>
                        <div className="portal-rounds__slots">
                          <SlotCountChips beatmaps={beatmaps} slotColors={slotColors} />
                        </div>
                      </Stack>
                    ) : (
                      <Text muted>{t("edition.roundNoMappool")}</Text>
                    )}
                  </Stack>
                </Panel.Body>
              </Panel>
            )
          })}
        </div>
      )}
      <ListPagination
        page={page.meta.page}
        limit={page.meta.limit}
        total={page.meta.total}
        pages={page.meta.pages}
        shown={rounds.length}
        disabled={roundsQuery.isFetching}
        onPageChange={paging.setPage}
        onLimitChange={paging.setLimit}
      />
    </Stack>
  )
}
