"use client"

import type { TeamListItemView } from '@osutourney/contracts/entity-views';
import { EmptyState, LoadingState, Stack } from "@osutourney/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useCallback, useEffect, useMemo } from "react"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { FilterSelect, ListFilters } from "@/components/list-filters"
import { labelOf } from "@/components/resource-list"
import { listRounds, syncEditionCompetition } from "@/features/competition/api"
import { GroupStagePanel } from "@/features/competition/group-stage-panel"
import { listTeams } from "@/features/dashboard/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { matchesAnyPrefix, useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { toEntityId } from "@/lib/public-id"
import { isGroupsRound } from "@/lib/round-kind"
import { rowsOf, asPagedList } from "@/lib/paged-list"
import { useUrlFilters } from "@/lib/use-url-filters"

const FILTER_KEYS = ["q", "round", "team"] as const

export default function GroupsPage() {
  const { t } = useSiteI18n()
  const { edition_id } = useParams<{ edition_id: string }>()
  const editionIdNum = toEntityId(edition_id)
  const qc = useQueryClient()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })

  const rounds = useQuery({
    queryKey: ["rounds", edition_id],
    queryFn: () => listRounds(editionIdNum),
  })
  const teams = useQuery({
    queryKey: ["teams", edition_id],
    queryFn: () => listTeams({ edition_id }),
  })

  const room = useMemo(() => ({ edition_id: editionIdNum }), [editionIdNum])
  useRealtimeRoom(room, (event) => {
    if (!matchesAnyPrefix(event, ["match", "bracket", "lobby", "round", "competition"])) return
    void qc.invalidateQueries({ queryKey: ["group-stage"] })
  })

  // Groups are drawn on their own when the seeds are ready; this only asks the server to catch up.
  useEffect(() => {
    let cancelled = false
    void syncEditionCompetition(edition_id)
      .then(() => {
        if (!cancelled) void qc.invalidateQueries({ queryKey: ["group-stage"] })
      })
      .catch((error: unknown) => console.warn("competition sync failed", error))
    return () => {
      cancelled = true
    }
  }, [edition_id, qc])

  const groupRounds = useMemo(
    () => (rowsOf(rounds.data)).filter(isGroupsRound),
    [rounds.data],
  )
  const activeRoundId = filters.values.round || (groupRounds[0] ? String(groupRounds[0].id) : "")
  const teamName = useMemo(
    () => new Map(asPagedList<TeamListItemView>(teams.data ?? []).items.map((team) => [String(team.id), labelOf(team)])),
    [teams.data],
  )

  const nameOf = useCallback((id: number) => teamName.get(String(id)) ?? `#${id}`, [teamName])
  const teamOptions = useMemo(
    () => [...teamName.entries()].map(([value, label]) => ({ value, label })),
    [teamName],
  )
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
        {rounds.isLoading ? <LoadingState /> : null}
        {!rounds.isLoading && groupRounds.length === 0 ? (
          <EmptyState title={t("dashboard:groups.noRound")} description={t("dashboard:groups.noRoundHint")} />
        ) : null}
        {activeRoundId ? (
          <GroupStagePanel
            key={activeRoundId}
            roundId={Number(activeRoundId)}
            teamName={nameOf}
            team={filters.values.team}
            query={filters.values.q}
          />
        ) : null}
      </Stack>
    </EditionPageChrome>
  )
}
