"use client"

import { EmptyState, LoadingState, Panel, Stack, Text } from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo } from "react"
import { DataTable } from "@/components/data-table"
import { EditionPageChrome } from "@/components/edition-page-chrome"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { labelOf } from "@/components/resource-list"
import { listMatches, listRounds } from "@/features/competition/api"
import { listTeams } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { computeGroupStandings, type StandingRow } from "@/lib/group-standings"
import { toEntityId } from "@/lib/public-id"
import { isGroupsRound } from "@/lib/round-kind"
import { asPagedList, slicePaged } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"

type Row = Record<string, unknown>

const FILTER_KEYS = ["q", "round", "team"] as const

export default function GroupsPage() {
  const { t } = useSiteI18n()
  const { edition_id } = useParams<{ edition_id: string }>()
  const editionIdNum = toEntityId(edition_id)
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()

  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(editionIdNum),
  })
  const matches = useQuery({
    queryKey: ["matches", edition_id],
    queryFn: () => listMatches(editionIdNum),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const room = useMemo(() => ({ edition_id: editionIdNum }), [editionIdNum])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["match", "round", "competition"])) return
    void qc.invalidateQueries({ queryKey: ["matches", edition_id] })
  })

  const groupRounds = useMemo(
    () => ((rounds.data ?? []) as Row[]).filter(isGroupsRound),
    [rounds.data],
  )
  const activeRoundId = filters.values.round || (groupRounds[0] ? String(groupRounds[0].id) : "")
  const teamName = useMemo(
    () => new Map(asPagedList<Row>(teams.data ?? []).items.map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )

  const groups = useMemo(() => {
    const inRound = asPagedList<Row>(matches.data ?? []).items.filter(
      (match) => activeRoundId !== "" && String(match.round_id ?? "") === activeRoundId,
    )
    return computeGroupStandings(inRound)
  }, [matches.data, activeRoundId])
  const teamOptions = useMemo(
    () => [...teamName.entries()].map(([value, label]) => ({ value, label })),
    [teamName],
  )
  const visibleGroups = useMemo(() => {
    const query = filters.values.q.trim().toLowerCase()
    const { team } = filters.values
    return groups
      .map((group) => ({
        ...group,
        rows: group.rows.filter(
          (row) =>
            (!team || row.teamId === team) &&
            (!query || (teamName.get(row.teamId) ?? row.teamId).toLowerCase().includes(query)),
        ),
      }))
      .filter((group) => group.rows.length > 0)
  }, [groups, filters.values, teamName])
  const groupPage = useMemo(
    () => slicePaged(visibleGroups, paging.page, paging.limit),
    [visibleGroups, paging.page, paging.limit],
  )

  const isLoading = rounds.isLoading || matches.isLoading

  return (
    <EditionPageChrome
      title={t("dashboard:groups.title")}
      description={t("dashboard:groups.description")}
    >
      <Stack spacing="loose">
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:groups.searchPlaceholder")}
          activeCount={filters.values.q || filters.values.team ? 1 : 0}
          onClear={() => filters.set({ q: "", team: "" })}
        >
          {groupRounds.length > 1 ? (
            <FilterSelect
              label={t("dashboard:common.colRound")}
              value={activeRoundId}
              onChange={(round) => filters.set({ round })}
              options={groupRounds.map((round) => ({ value: String(round.id), label: labelOf(round) }))}
            />
          ) : null}
          <FilterSelect
            label={t("dashboard:rows.team")}
            value={filters.values.team}
            onChange={(team) => filters.set({ team })}
            options={teamOptions}
          />
        </ListFilters>
        {isLoading ? <LoadingState /> : null}
        {!isLoading && groupRounds.length === 0 ? (
          <EmptyState title={t("dashboard:groups.noRound")} description={t("dashboard:groups.noRoundHint")} />
        ) : null}
        {!isLoading && groupRounds.length > 0 && groups.length === 0 ? (
          <EmptyState title={t("dashboard:groups.empty")} description={t("dashboard:groups.emptyHint")} />
        ) : null}

        <div className="page-grid page-grid--cards">
          {groupPage.items.map((group) => (
            <Panel key={group.name}>
              <Panel.Header>
                <Text style={{ fontWeight: 600 }}>{t("dashboard:groups.group", { name: group.name })}</Text>
              </Panel.Header>
              <Panel.Body>
                <DataTable<StandingRow & { id: string }>
                  rows={group.rows.map((row) => ({ ...row, id: row.teamId }))}
                  columns={[
                    { key: "rank", header: "#", cell: (row) => row.rank },
                    {
                      key: "team",
                      header: t("dashboard:rows.team"),
                      cell: (row) => teamName.get(row.teamId) ?? row.teamId,
                    },
                    { key: "record", header: t("dashboard:groups.record"), cell: (row) => `${row.wins}-${row.losses}` },
                    { key: "points", header: t("dashboard:groups.points"), cell: (row) => row.points },
                  ]}
                />
              </Panel.Body>
            </Panel>
          ))}
        </div>
        <ListPagination
          page={groupPage.meta.page}
          limit={groupPage.meta.limit}
          total={groupPage.meta.total}
          pages={groupPage.meta.pages}
          shown={groupPage.items.length}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>
    </EditionPageChrome>
  )
}
