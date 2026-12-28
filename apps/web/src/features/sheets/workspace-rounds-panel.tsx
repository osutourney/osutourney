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
} from '@osutourney/ui';
import { useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from 'react';
import { useNotify } from "@/components/notify/toast"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { BeatmapFormDialog, type BeatmapFormResult } from "@/features/mappool/beatmap-form-dialog"
import { getSiteCompetition, getSiteMappool, listSiteEditionMappools } from "@/features/site/api"
import {
  addWorkspaceOsuBeatmap,
  bulkAddWorkspaceRoundBeatmaps,
  deleteWorkspaceRound,
  deleteWorkspaceRoundBeatmap,
  updateWorkspaceRoundBeatmap,
  upsertWorkspaceRound,
} from "@/features/sheets/api"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord } from '@/lib/format-record';
import { nextSlot } from '@/lib/osu-beatmap';
import { asPagedList } from "@/lib/paged-list"
import {
  matchWorkspaceRoundByEditionId,
  pickActiveOrRecentRound,
} from "@/lib/pick-active-round"
import type { WinCondition } from "@/lib/score-visuals"
import "./workspace-rounds-panel.css"
import {
  type WorkspaceRound,
  type MapDraft,
  roundId,
  slotGroup,
  readRounds,
  beatmapIdsForRound,
  formBeatmap,
  beatmapDetails,
  readMappoolBeatmaps,
  readMetric,
} from './rounds-panel-model';
import { RoundsPanelHeader } from './rounds-panel-header';
import { RoundFormDialog } from './round-form-dialog';
import { AddMapsDialog } from './add-maps-dialog';
import { MapSettingsDialog } from './map-settings-dialog';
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
  const { t } = useSiteI18n()
  const notify = useNotify()
  const rounds = useMemo(() => readRounds(workspace), [workspace])
  const [internalActiveRound, setInternalActiveRound] = useState("")
  const activeRound = activeRoundId ?? internalActiveRound
  const setActiveRound = (next: string) => {
    setInternalActiveRound(next)
    onActiveRoundChange?.(next)
  }
  const [roundForm, setRoundForm] = useState<"create" | "edit" | null>(null)
  const [newRoundId, setNewRoundId] = useState("")
  const [newRoundName, setNewRoundName] = useState("")
  const [newRoundNotes, setNewRoundNotes] = useState("")
  /** Map open in the beatmap form of an independent sheet; null while adding one. */
  const [editedMap, setEditedMap] = useState<ReturnType<typeof formBeatmap> | null>(null)
  const [deleteRoundOpen, setDeleteRoundOpen] = useState(false)
  const [addMapsOpen, setAddMapsOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [selectedMappool, setSelectedMappool] = useState("")
  const [selectedBeatmaps, setSelectedBeatmaps] = useState<string[]>([])
  const [deleteBeatmapId, setDeleteBeatmapId] = useState("")
  const [modTab, setModTab] = useState("")
  const [mapDrafts, setMapDrafts] = useState<MapDraft[]>([])
  const [savingMaps, setSavingMaps] = useState(false)

  const currentRound = rounds.find((row) => row.round_id === activeRound) ?? rounds[0] ?? null
  const workspaceId = roundId(workspace?.id)
  const canSaveRound = Boolean(
    editionId ? roundForm === "edit" || newRoundId : newRoundName.trim(),
  )
  const slotColors = resolveSlotColors(readEditionSettings(workspace?.settings))

  const editionRounds = useQuery({
    // Public endpoints: a team only picks what its edition already shows.
    queryKey: ["site-rounds", editionId],
    queryFn: () => getSiteCompetition(editionId!, "rounds"),
    enabled: Boolean(editionId),
  })

  useEffect(() => {
    if (!rounds.length) {
      if (activeRound) {
        setInternalActiveRound("")
        onActiveRoundChange?.("")
      }
      return
    }
    if (activeRound && rounds.some((row) => row.round_id === activeRound)) return
    const catalog = asPagedList(editionRounds.data ?? []).items.map((row) => {
      const data = asRecord(row) ?? {}
      return {
        id: roundId(data.id),
        index: data.index as string | number | undefined,
        status: String(data.status ?? ""),
        enabled: data.enabled !== false,
      }
    })
    const picked = pickActiveOrRecentRound(catalog)
    const matched = matchWorkspaceRoundByEditionId(rounds, picked?.id) ?? rounds[0]!
    setInternalActiveRound(matched.round_id)
    onActiveRoundChange?.(matched.round_id)
    // Only re-pick when the workspace round list or catalog changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid re-picking on parent callback identity
  }, [rounds, editionRounds.data, activeRound])

  const mappools = useQuery({
    queryKey: ["site-mappools", editionId],
    queryFn: () => listSiteEditionMappools(editionId!),
    enabled: Boolean(editionId),
  })

  const mappool = useQuery({
    queryKey: ["site-mappool", selectedMappool],
    queryFn: () => getSiteMappool(selectedMappool),
    enabled: Boolean(selectedMappool),
  })

  const availableBeatmaps = useMemo(
    () => (mappool.data ? readMappoolBeatmaps(mappool.data) : []),
    [mappool.data],
  )

  const currentBeatmaps = currentRound ? beatmapIdsForRound(workspace, currentRound.round_id) : []
  const addableIds = availableBeatmaps
    .map((map) => map.id)
    .filter((id) => id && !currentBeatmaps.includes(id))
  const lastSlot = currentRound && currentBeatmaps.length
    ? String(beatmapDetails(workspace, currentRound.round_id, currentBeatmaps.at(-1)!).slot ?? "")
    : ""
  const allSelected = addableIds.length > 0 && selectedBeatmaps.length === addableIds.length

  const modGroups = useMemo(() => {
    const groups = new Set<string>()
    for (const draft of mapDrafts) {
      const group = slotGroup(draft.slot)
      if (group) groups.add(group)
    }
    return [...groups]
  }, [mapDrafts])

  const filteredDrafts = useMemo(() => {
    if (!modTab) return mapDrafts
    return mapDrafts.filter((row) => slotGroup(row.slot) === modTab)
  }, [mapDrafts, modTab])

  function acceptWorkspace(next: unknown) {
    if (next && typeof next === "object") onWorkspaceChange(next as Record<string, unknown>)
  }

  function reportError(error: unknown) {
    notify.error(error)
  }

  function buildDrafts(source: typeof workspace, round: WorkspaceRound): MapDraft[] {
    return beatmapIdsForRound(source, round.round_id).map((id) => {
      const details = beatmapDetails(source, round.round_id, id)
      const prep = asRecord(details.prep) ?? {}
      const slot = String(details.slot ?? prep.slot ?? "")
      return {
        id,
        title: String(details.title ?? prep.title ?? id),
        slot,
        cover: String(details.cover ?? prep.cover ?? ""),
        artist: String(details.artist ?? prep.artist ?? ""),
        difficulty: String(details.difficulty ?? prep.difficulty ?? ""),
        notes: String(details.notes ?? ""),
        rankingMetric: readMetric(details.rankingMetric ?? prep.rankingMetric),
        enableFreeMod:
          details.enableFreeMod === true ||
          prep.enableFreeMod === true ||
          slotGroup(slot) === "FM",
      }
    })
  }

  function openAddMaps() {
    // Its list of maps was read when it opened and would miss the new ones.
    if (!editionId) setManageOpen(false)
    setEditedMap(null)
    setSelectedMappool(mappoolOptions[0]?.value ?? "")
    setSelectedBeatmaps([])
    setAddMapsOpen(true)
  }

  function openEditMap(id: string) {
    if (!currentRound) return
    setManageOpen(false)
    setEditedMap(formBeatmap(workspace, currentRound.round_id, id))
    setAddMapsOpen(true)
  }

  async function saveOsuMap(map: BeatmapFormResult) {
    if (!workspaceId || !currentRound) return
    const { beatmapSetId, coverUrl, rankingMetric, enableFreeMod, ...metadata } = map.metadata
    acceptWorkspace(
      await addWorkspaceOsuBeatmap(workspaceId, currentRound.round_id, {
        osu_beatmap_id: map.osuBeatmapId,
        replaces_beatmap_id: editedMap ? Number(editedMap.id) : undefined,
        slot: map.slot,
        title: map.title || undefined,
        artist: map.artist || undefined,
        difficulty: map.difficulty || undefined,
        mapper: map.mapper || undefined,
        mods: map.mods,
        cover: coverUrl ? String(coverUrl) : undefined,
        beatmapSetId: Number(beatmapSetId) || undefined,
        rankingMetric: rankingMetric ? readMetric(rankingMetric) : undefined,
        enableFreeMod: enableFreeMod === true || slotGroup(map.slot) === "FM",
        metadata,
      }),
    )
  }

  function openRoundForm(mode: "create" | "edit") {
    setNewRoundId("")
    setNewRoundName(mode === "edit" ? (currentRound?.name ?? "") : "")
    setNewRoundNotes(mode === "edit" ? (currentRound?.notes ?? "") : "")
    setRoundForm(mode)
  }

  function openManageMaps() {
    if (!currentRound) return
    const drafts = buildDrafts(workspace, currentRound)
    setMapDrafts(drafts)
    setModTab("")
    setManageOpen(true)
  }

  async function saveRound() {
    if (!workspaceId || !canSaveRound) return
    const edited = roundForm === "edit" ? currentRound?.round_id : undefined
    try {
      const next = await upsertWorkspaceRound(workspaceId, {
        round_id: edited ? Number(edited) : editionId ? Number(newRoundId) : undefined,
        name: newRoundName.trim() || undefined,
        notes: newRoundNotes.trim(),
      })
      acceptWorkspace(next)
      setRoundForm(null)
      if (edited) {
        notify.success(t("dashboard:common.saved"))
        return
      }
      // Without an edition the server numbers the round, and saves it last.
      const createdId = newRoundId || readRounds(asRecord(next) ?? undefined).at(-1)?.round_id
      setActiveRound(createdId ?? "")
      notify.success(t("dashboard:sheets.roundCreated"))
    } catch (error) {
      reportError(error)
    }
  }

  async function removeRound() {
    if (!workspaceId || !currentRound) return
    try {
      const next = await deleteWorkspaceRound(workspaceId, currentRound.round_id)
      acceptWorkspace(next)
      setActiveRound("")
      setDeleteRoundOpen(false)
      notify.success(t("dashboard:common.saved"))
    } catch (error) {
      reportError(error)
    }
  }

  async function addBeatmaps() {
    if (!workspaceId || !currentRound || selectedBeatmaps.length === 0) return
    try {
      let next = await bulkAddWorkspaceRoundBeatmaps(
        workspaceId,
        currentRound.round_id,
        selectedBeatmaps,
      )
      for (const id of selectedBeatmaps) {
        const map = availableBeatmaps.find((row) => row.id === id)
        if (!map) continue
        next = await updateWorkspaceRoundBeatmap(workspaceId, currentRound.round_id, id, {
          title: map.title || id,
          slot: map.slot,
          cover: map.cover || undefined,
          artist: map.artist || undefined,
          difficulty: map.difficulty || undefined,
          rankingMetric: readMetric(map.rankingMetric),
          enableFreeMod: map.enableFreeMod || slotGroup(map.slot) === "FM",
        })
      }
      acceptWorkspace(next)
      setAddMapsOpen(false)
      setSelectedBeatmaps([])
      if (manageOpen) {
        setMapDrafts(buildDrafts(asRecord(next) ?? undefined, currentRound))
      }
      notify.success(t("dashboard:sheets.roundMapsAdded"))
    } catch (error) {
      reportError(error)
    }
  }

  async function removeBeatmap() {
    if (!workspaceId || !currentRound || !deleteBeatmapId) return
    try {
      const next = await deleteWorkspaceRoundBeatmap(
        workspaceId,
        currentRound.round_id,
        deleteBeatmapId,
      )
      acceptWorkspace(next)
      setMapDrafts((rows) => rows.filter((row) => row.id !== deleteBeatmapId))
      setDeleteBeatmapId("")
      notify.success(t("dashboard:common.saved"))
    } catch (error) {
      reportError(error)
    }
  }

  async function saveMapSettings() {
    if (!workspaceId || !currentRound) return
    setSavingMaps(true)
    try {
      let next: unknown = workspace
      for (const draft of mapDrafts) {
        next = await updateWorkspaceRoundBeatmap(workspaceId, currentRound.round_id, draft.id, {
          notes: draft.notes,
          title: draft.title,
          slot: draft.slot,
          cover: draft.cover || undefined,
          artist: draft.artist || undefined,
          difficulty: draft.difficulty || undefined,
          rankingMetric: draft.rankingMetric,
          enableFreeMod: draft.enableFreeMod,
          prep: {
            rankingMetric: draft.rankingMetric,
            enableFreeMod: draft.enableFreeMod,
          },
        })
      }
      acceptWorkspace(next)
      setManageOpen(false)
      notify.success(t("dashboard:sheets.mapSettingsSaved"))
    } catch (error) {
      reportError(error)
    } finally {
      setSavingMaps(false)
    }
  }

  const editionOptions = asPagedList(editionRounds.data ?? []).items.map((row) => {
    const data = asRecord(row) ?? {}
    return {
      value: roundId(data.id),
      label:
        String(data.name ?? t("dashboard:sheets.roundColumn")) + ` #${String(data.index ?? "")}`,
    }
  })
  const mappoolOptions = asPagedList(mappools.data ?? []).items.map((row) => {
    const data = asRecord(row) ?? {}
    return { value: roundId(data.id), label: String(data.name ?? data.id) }
  })

  const winOptions: Array<{ value: WinCondition; label: string }> = [
    { value: "score", label: "Score" },
    { value: "score_v2", label: "ScoreV2" },
    { value: "accuracy", label: "Accuracy" },
    { value: "combo", label: "Combo" },
  ]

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
