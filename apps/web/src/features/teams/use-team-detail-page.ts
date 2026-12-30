"use client"

import type { PlayerListItemView } from "@osutourney/contracts/entity-views"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { rowUserDisplayName } from "@/components/entity-row-fields"
import {
  getTeam,
  getTeamRecords,
  listPlayers,
  patchTeam,
} from "@/lib/dashboard-api"
import { useFeedback } from "@/components/feedback/confirm-dialog"
import { useNotify } from "@/components/notify/toast"
import { asPagedList, withPageParams } from "@/lib/paged-list"
import { useListPage } from "@/lib/use-list-page"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useState } from "react"

export function useTeamDetailPage() {
  const { t } = useSiteI18n()
  const { lng, guild_id, tournament_id, edition_id, team_id } = useParams<{
    lng: string
    guild_id: string
    tournament_id: string
    edition_id: string
    team_id: string
  }>()
  const base = `/${lng}/dashboard/${guild_id}/tournaments/${tournament_id}/editions/${edition_id}`
  const notify = useNotify()
  const feedback = useFeedback()
  const qc = useQueryClient()
  const paging = useListPage()
  const [name, setName] = useState("")

  const query = useQuery({
    queryKey: ["team", team_id],
    queryFn: () => getTeam(team_id),
  })
  const players = useQuery({
    queryKey: ["players", edition_id, "team", team_id, paging.page, paging.limit],
    queryFn: () =>
      listPlayers(
        withPageParams(
          {
            edition_id,
            team: team_id,
          },
          paging.page,
          paging.limit,
        ),
      ),
  })
  const records = useQuery({
    queryKey: ["team-records", edition_id],
    queryFn: () => getTeamRecords(edition_id),
  })
  const rosterPage = asPagedList<PlayerListItemView>(players.data, paging.limit)
  const roster = rosterPage.items
  const record = useMemo(
    () => (records.data ?? []).find((row) => String(row.team_id) === team_id) ?? null,
    [records.data, team_id],
  )
  const playerNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const player of roster) {
      map.set(String(player.id), rowUserDisplayName(player))
    }
    return map
  }, [roster])

  useEffect(() => {
    if (!query.data) return
    const row = query.data as Record<string, unknown>
    setName(String(row.name ?? ""))
  }, [query.data])

  useEffect(() => {
    if (query.isError) notify.error(query.error)
  }, [query.isError, query.error, notify])

  const save = useMutation({
    mutationFn: () => patchTeam(team_id, { name: name.trim() }),
    onSuccess: () => {
      notify.success(t("dashboard:teams.saved"))
      void qc.invalidateQueries({ queryKey: ["team", team_id] })
      void qc.invalidateQueries({ queryKey: ["teams", edition_id] })
    },
    onError: (e) => notify.error(e),
  })

  return {
    t,
    edition_id,
    team_id,
    base,
    notify,
    feedback,
    qc,
    paging,
    name,
    setName,
    query,
    players,
    rosterPage,
    roster,
    record,
    playerNameById,
    save,
  }
}

export type TeamDetailPageModel = ReturnType<typeof useTeamDetailPage>
