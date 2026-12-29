"use client"

import { toEntityId } from "@/lib/public-id"
import {
  Button,
  EmptyState,
  LoadingState,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useState } from "react"
import { RequireAuth } from "@/features/auth/require-auth"
import { patchEdition } from "@/features/dashboard/api"
import {
  generateLineup,
  getUserWorkspaceByTeam,
  getWorkspace,
  getTeamSheet,
  importTeamSheetScores,
  patchTeamSheetField,
  putTeamSheetComment,
  putTeamSheetComfort,
  putTeamSheetMark,
  putTeamSheetVote,
} from "@/features/sheets/api"
import { WorkspaceMembersPanel } from "@/features/sheets/workspace-members-panel"
import {
  beatmapIdsForRound,
  roundBeatmapSummaries,
  WorkspaceRoundsPanel,
} from "@/features/sheets/workspace-rounds-panel"
import { useRealtimeRoom } from "@/features/realtime/use-realtime-room"
import { useRealtimePresence } from "@/features/realtime/use-realtime-presence"
import { RealtimePresenceAvatars } from "@/components/realtime-presence-avatars"
import { useNotify } from "@/components/notify/toast"
import { SheetSettingsPanel } from "@/features/sheets/sheet-settings-panel"
import { AvailabilitySchedulePanel } from "@/components/availability-schedule-panel"
import { TeamAvailabilityCalendar } from "@/components/team-availability-calendar"
import { WorkspaceScoresGrid } from "@/features/sheets/workspace-scores-grid"
import { useAuth } from "@/features/auth/auth-provider"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord, asRecordArray } from "@/lib/format-record"
import {
  WorkspaceAppShell,
  type WorkspaceSection,
} from "@/components/shells/workspace-app-shell"
import "@/components/shells/shell.css"

export default function SheetDetailPage() {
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
        ? {
            room: `team-sheet:${sheet_id}` as const,
            presence: { name: user.username, avatarUrl: user.avatarUrl },
          }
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

  if (sheet.isLoading) return <LoadingState />
  if (sheet.isError) {
    return (
      <EmptyState title={t("dashboard:sheets.loadFailed")} description={sheet.error.message}>
        <Button onClick={() => void sheet.refetch()}>{t("dashboard:list.retry")}</Button>
        <Button variant="outline" render={<Link href={`/${lng}/my-teams`} />}>
          {t("nav.myTeams")}
        </Button>
      </EmptyState>
    )
  }

  const workspaceName = String(
    workspace.data?.name ?? sheet.data?.name ?? t("dashboard:sheets.title"),
  )
  const userId = user?.id != null ? String(user.id) : ""
  const workspaceMembers = asRecordArray(workspace.data?.members).map((member) => String(member.user_id ?? ""))
  const workspaceSettings = asRecord(workspace.data?.settings)
  // Staff open sheets without being in them; the server has the last word.
  const leadsWorkspace = !workspaceMembers.includes(userId) || [
    workspace.data?.captain_id, workspaceSettings?.captain_user_id, workspaceSettings?.owner_user_id,
  ].some((id) => id != null && String(id) === userId)

  // Edits answer the bare row: keep the name, members and sheets read with the page.
  const acceptWorkspace = (next: Record<string, unknown>) => {
    qc.setQueryData<Record<string, unknown> | null>(
      ["user-workspace", workspaceId || teamId],
      (current) => ({ ...current, ...next }),
    )
    // Brings the osu! ids and covers of the maps just added.
    void qc.invalidateQueries({ queryKey: ["user-workspace", workspaceId || teamId] })
  }
  const roundWithoutMaps = Boolean(activeRoundId) && roundBeatmapIds.length === 0

  const sectionBody =
    section === "scores" ? (
      <Stack spacing="loose" className="workspace-app-shell__scores">
        <WorkspaceRoundsPanel
          workspace={workspace.data ?? undefined}
          editionId={editionId || undefined}
          activeRoundId={activeRoundId}
          onActiveRoundChange={setActiveRoundId}
          onWorkspaceChange={acceptWorkspace}
        />

        {roundWithoutMaps ? null : (
        <WorkspaceScoresGrid
          sheet={sheet.data}
          gamemode={workspace.data?.gamemode}
          userId={user?.id != null ? String(user.id) : undefined}
          allowedBeatmapIds={activeRoundId ? roundBeatmapIds : null}
          roundBeatmaps={activeRoundId ? roundBeatmaps : undefined}
          onComfort={(beatmap_id, comfort) =>
            void putTeamSheetComfort(sheet_id, {
              player_id: toEntityId(user!.id),
              beatmap_id: toEntityId(beatmap_id),
              comfort,
            })
              .then(() => void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] }))
              .catch((e) => notify.error(e))
          }
          onVote={(beatmap_id, vote) =>
            void putTeamSheetVote(sheet_id, {
              player_id: toEntityId(user!.id),
              beatmap_id: toEntityId(beatmap_id),
              vote: vote === "none" ? null : vote,
            })
              .then(() => {
                notify.success(t("dashboard:sheets.vote"))
                void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
              })
              .catch((e) => notify.error(e))
          }
          onMark={(beatmap_id, mark) =>
            void putTeamSheetMark(sheet_id, {
              beatmap_id: toEntityId(beatmap_id),
              mark: mark ?? null,
            })
              .then(() => {
                notify.success(t("dashboard:sheets.mark"))
                void qc.invalidateQueries({ queryKey: ["sheet", sheet_id] })
              })
              .catch((e) => notify.error(e))
          }
          onComment={(beatmap_id, comment) => saveComment.mutate({ beatmap_id, comment })}
          onSaveScores={(rows) => saveScores.mutate(rows)}
          onImport={(input) => importScores.mutateAsync(input)}
          // Lineups are generated from an edition's mappool and roster.
          onGenerateLineup={
            editionId
              ? (beatmapId) => generateLineupMutation.mutate({ beatmap_id: Number(beatmapId) })
              : undefined
          }
          onNotify={(message) => notify.success(message)}
          disabled={!user?.id}
        />
        )}
      </Stack>
    ) : section === "availability" ? (
      <Stack spacing="loose" className="workspace-app-shell__section-panel">
        <Tabs defaultValue="team">
          <TabsList>
            <TabsTrigger value="team">{t("dashboard:sheets.teamColumn")}</TabsTrigger>
            <TabsTrigger value="mine">{t("dashboard:sheets.availabilityMe")}</TabsTrigger>
          </TabsList>
          <TabsContent value="team">
            <TeamAvailabilityCalendar teamId={teamId || undefined} editionId={editionId || undefined} />
          </TabsContent>
          <TabsContent value="mine">
            <AvailabilitySchedulePanel editionId={editionId ? editionId : undefined} />
          </TabsContent>
        </Tabs>
      </Stack>
    ) : (
      <div className="workspace-app-shell__section-panel">
        <SheetSettingsPanel
          sheet={sheet.data}
          workspace={workspace.data}
          canManage={leadsWorkspace}
          editionId={editionId || undefined}
          saving={saveMeta.isPending}
          editionSaving={saveEdition.isPending}
          onSave={(value) => saveMeta.mutate(value)}
          onSaveEdition={(value) => saveEdition.mutate(value)}
          onWorkspaceChange={acceptWorkspace}
          members={
            <WorkspaceMembersPanel
              workspace={workspace.data ?? undefined}
              teamId={teamId}
              lng={lng}
              canManage={leadsWorkspace}
              onWorkspaceChange={acceptWorkspace}
            />
          }
        />
      </div>
    )

  return (
    <RequireAuth>
      <WorkspaceAppShell
        lng={lng}
        workspaceName={workspaceName}
        workspaceSubtitle={t("dashboard:sheets.description")}
        listHref={`/${lng}/my-teams`}
        section={section}
        onSectionChange={setSection}
        headerExtra={<RealtimePresenceAvatars viewers={presenceViewers} />}
      >
        {sectionBody}
      </WorkspaceAppShell>
    </RequireAuth>
  )
}
