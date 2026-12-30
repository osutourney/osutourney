"use client"

import type { TeamWorkspaceView } from "@osutourney/contracts/read-views"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { listMyTeams, type MyTeamCard } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { ensureEditionTeamWorkspace, listMyWorkspaces } from "@/features/sheets/api"
import { filterIndependentWorkspaces } from "@/features/dashboard/my-teams-filters"
import { asPagedList, joinPagedLists, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useUrlFilters } from "@/lib/use-url-filters"
import { sheetIdFromEnsureResult } from "@/lib/workspace-rows"
import { FILTER_KEYS, WORKSPACES_LIMIT } from "@/features/dashboard/my-teams-model"

export function useMyTeamsPage({ lng }: { lng: string }) {
  const { t } = useSiteI18n(lng)
  const notify = useNotify()
  const router = useRouter()
  const { user, loading: authLoading, login } = useAuth()
  const filters = useUrlFilters(FILTER_KEYS, { searchKey: "q" })
  const paging = useListPage()
  const [createOpen, setCreateOpen] = useState(false)

  const showTeams = filters.values.kind !== "independent"
  const showWorkspaces =
    filters.values.kind !== "team"
    && !filters.values.tournament
    && !filters.values.edition
    && !filters.values.gamemode
  const query = useQuery({
    queryKey: ["my-teams", paging.page, paging.limit, filters.values],
    queryFn: () =>
      listMyTeams(
        withPageParams(
          {
            q: filters.values.q,
            tournament: filters.values.tournament,
            edition: filters.values.edition,
            gamemode: filters.values.gamemode,
          },
          paging.page,
          paging.limit,
        ),
      ),
    enabled: Boolean(user) && showTeams,
  })
  const workspacesQuery = useQuery({
    queryKey: ["my-workspaces", filters.values.q],
    queryFn: () =>
      listMyWorkspaces(
        withPageParams({ q: filters.values.q, standalone: "true" }, 1, WORKSPACES_LIMIT),
      ),
    enabled: Boolean(user) && showWorkspaces,
  })

  // Team cards open their workspace directly (created on first visit).
  const openTeam = useMutation({
    mutationFn: (editionId: number) => ensureEditionTeamWorkspace(String(editionId)),
    onSuccess: (data) => {
      const sheetId = sheetIdFromEnsureResult(data as Record<string, unknown>)
      if (!sheetId) {
        notify.error(t("edition.myTeamSheetMissing"))
        return
      }
      router.push(`/${lng}/sheets/${sheetId}`)
    },
    onError: (e) => notify.error(e),
  })

  const teamPage = useMemo(() => asPagedList<MyTeamCard>(query.data, paging.limit), [query.data, paging.limit])
  const workspaces = useMemo(
    () => asPagedList<TeamWorkspaceView>(workspacesQuery.data).items,
    [workspacesQuery.data],
  )
  const facets = teamPage.meta.facets
  const options = {
    tournaments: Array.isArray(facets?.tournaments)
      ? (facets.tournaments as { value: string; label: string }[])
      : [],
    editions: Array.isArray(facets?.editions)
      ? (facets.editions as { value: string; label: string; tournament?: string }[])
          .filter((row) => !filters.values.tournament || row.tournament === filters.values.tournament)
          .map(({ value, label }) => ({ value, label }))
      : [],
    gamemodes: Array.isArray(facets?.gamemodes) ? facets.gamemodes.map(String) : [],
  }
  const list = joinPagedLists(
    showTeams ? teamPage : asPagedList<MyTeamCard>([]),
    showWorkspaces ? filterIndependentWorkspaces(workspaces, filters.values) : [],
    paging.page,
    paging.limit,
  )
  const visibleTeams = list.first
  const visibleWorkspaces = list.rest
  const total = list.meta.total
  const shown = visibleTeams.length + visibleWorkspaces.length
  const loading = query.isLoading || workspacesQuery.isLoading

  return {
    t,
    user,
    authLoading,
    login,
    filters,
    paging,
    createOpen,
    setCreateOpen,
    query,
    workspacesQuery,
    openTeam,
    options,
    list,
    visibleTeams,
    visibleWorkspaces,
    total,
    shown,
    loading,
    lng,
  }
}

export type MyTeamsPageModel = ReturnType<typeof useMyTeamsPage>
