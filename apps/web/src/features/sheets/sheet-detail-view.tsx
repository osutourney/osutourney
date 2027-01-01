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
import Link from "next/link"
import { RequireAuth } from "@/features/auth/require-auth"
import { putTeamSheetComfort, putTeamSheetMark, putTeamSheetVote } from "@/features/sheets/api"
import { WorkspaceMembersPanel } from "@/features/sheets/workspace-members-panel"
import { WorkspaceRoundsPanel } from "@/features/sheets/workspace-rounds-panel"
import { RealtimePresenceAvatars } from "@/components/realtime-presence-avatars"
import { SheetSettingsPanel } from "@/features/sheets/sheet-settings-panel"
import { AvailabilitySchedulePanel } from "@/features/sheets/availability-schedule-panel"
import { TeamAvailabilityCalendar } from "@/features/sheets/team-availability-calendar"
import { WorkspaceScoresGrid } from "@/features/sheets/workspace-scores-grid"
import { asRecord, asRecordArray } from "@/lib/format-record"
import { WorkspaceAppShell } from "@/components/shells/workspace-app-shell"
import type { SheetDetailPageModel } from "@/features/sheets/use-sheet-detail-page"

export function SheetDetailView({ model }: { model: SheetDetailPageModel }) {
  const {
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
  } = model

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

  const isEditor = asRecordArray(workspace.data?.members)
    .some((member) => String(member.user_id ?? "") === userId && member.is_editor === true)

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

  const renderSection = () => {
    if (section === "scores") {
      return (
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
              editionId && (leadsWorkspace || isEditor)
                ? (beatmapId) => generateLineupMutation.mutate({ beatmap_id: Number(beatmapId) })
                : undefined
            }
            onNotify={(message) => notify.success(message)}
            disabled={!user?.id}
          />
          )}
        </Stack>
      )
    }
    if (section === "availability") {
      return (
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
      )
    }
    return (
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
  }
  const sectionBody = renderSection()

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
