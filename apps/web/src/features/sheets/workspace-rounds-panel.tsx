"use client"

import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { BeatmapFormDialog } from "@/features/mappool/beatmap-form-dialog"
import { nextSlot } from "@/lib/osu-beatmap"
import { RoundsPanelHeader } from "./rounds-panel-header"
import { RoundFormDialog } from "./round-form-dialog"
import { AddMapsDialog } from "./add-maps-dialog"
import { MapSettingsDialog } from "./map-settings-dialog"
import { useWorkspaceRoundsPanel } from "./use-workspace-rounds-panel"
import "./workspace-rounds-panel.css"

export { beatmapIdsForRound, roundBeatmapSummaries } from './rounds-panel-model';

export function WorkspaceRoundsPanel({
  workspace,
  editionId,
  canManage = true,
  activeRoundId,
  onActiveRoundChange,
  onWorkspaceChange,
}: {
  workspace: Record<string, unknown> | undefined
  editionId?: string
  canManage?: boolean
  /** Controlled active workspace round id (`settings.rounds[].round_id`). */
  activeRoundId?: string
  onActiveRoundChange?: (roundId: string) => void
  onWorkspaceChange: (next: Record<string, unknown>) => void
}) {
  const {
    t,
    rounds,
    setActiveRound,
    roundForm,
    setRoundForm,
    newRoundId,
    setNewRoundId,
    newRoundName,
    setNewRoundName,
    newRoundNotes,
    setNewRoundNotes,
    editedMap,
    deleteRoundOpen,
    setDeleteRoundOpen,
    addMapsOpen,
    setAddMapsOpen,
    manageOpen,
    setManageOpen,
    selectedMappool,
    setSelectedMappool,
    selectedBeatmaps,
    setSelectedBeatmaps,
    deleteBeatmapId,
    setDeleteBeatmapId,
    modTab,
    setModTab,
    setMapDrafts,
    savingMaps,
    currentRound,
    canSaveRound,
    slotColors,
    availableBeatmaps,
    currentBeatmaps,
    addableIds,
    lastSlot,
    allSelected,
    modGroups,
    filteredDrafts,
    openAddMaps,
    openEditMap,
    saveOsuMap,
    openRoundForm,
    openManageMaps,
    saveRound,
    removeRound,
    addBeatmaps,
    removeBeatmap,
    saveMapSettings,
    editionOptions,
    mappoolOptions,
    winOptions,
  } = useWorkspaceRoundsPanel({ workspace, editionId, canManage, activeRoundId, onActiveRoundChange, onWorkspaceChange })

  return (
    <Stack spacing="tight">
      <RoundsPanelHeader
        rounds={rounds}
        currentRound={currentRound}
        setActiveRound={setActiveRound}
        t={t}
        canManage={canManage}
        openRoundForm={openRoundForm}
        openAddMaps={openAddMaps}
        openManageMaps={openManageMaps}
        setDeleteRoundOpen={setDeleteRoundOpen}
      />
      {currentRound?.notes ? <Text muted>{currentRound.notes}</Text> : null}
      {currentRound && currentBeatmaps.length === 0 ? (
        <EmptyState title={t("dashboard:sheets.roundNoMaps")}>
          {canManage ? (
            <Button onClick={openAddMaps}>{t("dashboard:sheets.roundAddMaps")}</Button>
          ) : null}
        </EmptyState>
      ) : null}

      <RoundFormDialog
        roundForm={roundForm}
        setRoundForm={setRoundForm}
        t={t}
        editionId={editionId}
        editionOptions={editionOptions}
        newRoundId={newRoundId}
        setNewRoundId={setNewRoundId}
        newRoundName={newRoundName}
        setNewRoundName={setNewRoundName}
        newRoundNotes={newRoundNotes}
        setNewRoundNotes={setNewRoundNotes}
        saveRound={saveRound}
        canSaveRound={canSaveRound}
      />

      <Dialog open={deleteRoundOpen} onOpenChange={setDeleteRoundOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.roundDelete")}</DialogTitle>
          </DialogHeader>
          <Text muted>{t("dashboard:sheets.roundConfirmDelete")}</Text>
          <Toolbar>
            <Button variant="destructive" onClick={() => void removeRound()}>
              {t("dashboard:common.confirm")}
            </Button>
            <Button variant="outline" onClick={() => setDeleteRoundOpen(false)}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>

      {!editionId && currentRound ? (
        <BeatmapFormDialog
          mode={editedMap ? "edit" : "create"}
          open={addMapsOpen}
          onOpenChange={setAddMapsOpen}
          beatmap={editedMap}
          initialSlot={nextSlot(lastSlot || "NM0")}
          slotColors={slotColors}
          save={saveOsuMap}
        />
      ) : null}
      <AddMapsDialog
        addMapsOpen={addMapsOpen}
        editionId={editionId}
        setAddMapsOpen={setAddMapsOpen}
        t={t}
        mappoolOptions={mappoolOptions}
        selectedMappool={selectedMappool}
        setSelectedMappool={setSelectedMappool}
        setSelectedBeatmaps={setSelectedBeatmaps}
        availableBeatmaps={availableBeatmaps}
        allSelected={allSelected}
        addableIds={addableIds}
        selectedBeatmaps={selectedBeatmaps}
        currentBeatmaps={currentBeatmaps}
        slotColors={slotColors}
        addBeatmaps={addBeatmaps}
      />

      <Dialog open={Boolean(deleteBeatmapId)} onOpenChange={(open) => !open && setDeleteBeatmapId("")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.roundDeleteMap")}</DialogTitle>
          </DialogHeader>
          <Toolbar>
            <Button variant="destructive" onClick={() => void removeBeatmap()}>
              {t("dashboard:common.confirm")}
            </Button>
            <Button variant="outline" onClick={() => setDeleteBeatmapId("")}>
              {t("dashboard:common.cancel")}
            </Button>
          </Toolbar>
        </DialogContent>
      </Dialog>

      <MapSettingsDialog
        manageOpen={manageOpen}
        setManageOpen={setManageOpen}
        t={t}
        modGroups={modGroups}
        modTab={modTab}
        slotColors={slotColors}
        setModTab={setModTab}
        filteredDrafts={filteredDrafts}
        setMapDrafts={setMapDrafts}
        winOptions={winOptions}
        editionId={editionId}
        openEditMap={openEditMap}
        setDeleteBeatmapId={setDeleteBeatmapId}
        openAddMaps={openAddMaps}
        savingMaps={savingMaps}
        saveMapSettings={saveMapSettings}
      />
    </Stack>
  )
}
