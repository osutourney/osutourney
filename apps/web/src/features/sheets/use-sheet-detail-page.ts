"use client"

import { toEntityId } from "@/lib/public-id"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { patchEdition } from "@/lib/dashboard-api"
import {
  generateLineup,
  getUserWorkspaceByTeam,
  getWorkspace,
  getTeamSheet,
  importTeamSheetScores,
  patchTeamSheetField,
  putTeamSheetComment,
} from "@/features/sheets/api"
import { beatmapIdsForRound, roundBeatmapSummaries } from "@/features/sheets/workspace-rounds-panel"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { useRealtimePresence } from "@/features/realtime/use-realtime-presence"
import { useNotify } from "@/components/notify/toast"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { type WorkspaceSection } from "@/components/shells/workspace-app-shell"

export function useSheetDetailPage() {
  const { lng, sheet_id } = useParams<{ lng: string; sheet_id: string }>()
  const { user } = useAuth()
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [section, setSection] = useState<WorkspaceSection>("scores")
  const [activeRoundId, setActiveRoundId] = useState("")

  const sheet = useQuery({
    queryKey: ["sheet", sheet_id],
    queryFn: () => getTeamSheet(sheet_id),
    enabled: Boolean(user),
  })

  const teamId = String(sheet.data?.team_id ?? "")
  const editionId = String(
    sheet.data?.edition_id ?? "",
  )
  const workspaceId = String(
    sheet.data?.workspace_id ?? "",
  )
  const workspace = useQuery({
    queryKey: ["user-workspace", workspaceId || teamId],
    queryFn: () =>
      workspaceId
        ? getWorkspace(workspaceId)
        : getUserWorkspaceByTeam(teamId),
    enabled: Boolean(user && (workspaceId || teamId)),
  })

  const room = useMemo(
    () =>
      sheet_id && user
        ? { room: `team-sheet:${sheet_id}` as const }
        : null,
    [sheet_id, user],
  )
  useRealtimeRoom(room, (event) => {
    if (event.includes("team_sheet") || event.includes("team-sheet")) {
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    }
  })
  const presenceViewers = useRealtimePresence(room, user?.id)

  const saveMeta = useMutation({
    mutationFn: (value: Record<string, unknown>) =>
      patchTeamSheetField(sheet_id, "meta", value),
    onSuccess: () => {
      notify.success(t("dashboard:sheets.metaSaved"))
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const generateLineupMutation = useMutation({
    mutationFn: (body?: { beatmap_id?: number }) => generateLineup(sheet_id, body),
    onSuccess: (generated) => {
      if (!generated.length) {
        notify.error(t("dashboard:sheets.lineupNotGenerated"))
        return
      }
      notify.success(t("dashboard:sheets.lineupGenerated"))
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const saveComment = useMutation({
    mutationFn: ({ beatmap_id, comment }: { beatmap_id: string; comment: string }) =>
      putTeamSheetComment(sheet_id, {
        player_id: toEntityId(user!.id),
        beatmap_id: toEntityId(beatmap_id),
        comment,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const saveScores = useMutation({
    mutationFn: (rows: Array<Record<string, unknown>>) =>
      patchTeamSheetField(sheet_id, "scores", rows),
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const importScores = useMutation({
    mutationFn: (input: { osuMatchId: string; replace: boolean }) =>
      importTeamSheetScores(sheet_id, input),
    onSuccess: (result) => {
      notify.success(t("dashboard:sheets.importTeamDone", { count: result.imported }))
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const saveEdition = useMutation({
    mutationFn: (value: Record<string, unknown>) => {
      const id = String(sheet.data?.edition_id ?? "")
      if (!id) throw new Error(t("dashboard:sheets.editionMissing"))
      return patchEdition(id, value)
    },
    onSuccess: () => {
      notify.success(t("dashboard:common.saved"))
      void qc.invalidateQueries({
        queryKey: ["dash-edition", sheet.data?.edition_id],
      })
      void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
    },
    onError: (e) => notify.error(e),
  })

  const roundBeatmapIds = useMemo(
    () => beatmapIdsForRound(workspace.data ?? undefined, activeRoundId),
    [workspace.data, activeRoundId],
  )
  const roundBeatmaps = useMemo(
    () => roundBeatmapSummaries(workspace.data ?? undefined, activeRoundId),
    [workspace.data, activeRoundId],
  )

  return {
    lng,
    sheet_id,
    user,
    t,
    notify,
    qc,
    section,
    setSection,
    activeRoundId,
    setActiveRoundId,
    sheet,
    teamId,
    editionId,
    workspaceId,
    workspace,
    presenceViewers,
    saveMeta,
    generateLineupMutation,
    saveComment,
    saveScores,
    importScores,
    saveEdition,
    roundBeatmapIds,
    roundBeatmaps,
  }
}

export type SheetDetailPageModel = ReturnType<typeof useSheetDetailPage>
