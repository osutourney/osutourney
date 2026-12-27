"use client"

import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  Input,
  SlotChip,
  Stack,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
  Textarea,
  Toolbar,
  sortBySlot,
} from "@osutourney/ui"
import { IconDots, IconPencil, IconPlus, IconSettings, IconTrash } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import { type CSSProperties, useEffect, useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { SlotFilter } from "@/components/slot-filter"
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
import { asRecord, asRecordArray } from "@/lib/format-record"
import { playedBeatmapStats } from "@osutourney/contracts"
import { coverUrlValue, nextSlot } from "@/lib/osu-beatmap"
import { asPagedList } from "@/lib/paged-list"
import {
  matchWorkspaceRoundByEditionId,
  pickActiveOrRecentRound,
} from "@/lib/pick-active-round"
import type { WinCondition } from "@/lib/score-visuals"
import "./workspace-rounds-panel.css"

type WorkspaceRound = {
  round_id: string
  name: string
  notes: string
}

type MapDraft = {
  id: string
  title: string
  slot: string
  cover: string
  artist: string
  difficulty: string
  notes: string
  rankingMetric: WinCondition
  enableFreeMod: boolean
}

function roundId(value: unknown): string {
  if (value == null || value === "") return ""
  return String(value)
}

function slotGroup(slot: string): string {
  return slot.trim().replace(/\d+$/, "").toUpperCase()
}

function readRounds(workspace: Record<string, unknown> | undefined): WorkspaceRound[] {
  const settings = asRecord(workspace?.settings) ?? {}
  return asRecordArray(settings.rounds)
    .map((row) => ({
      round_id: roundId(row.round_id ?? row.roundId ?? row.id),
      name: String(row.name ?? ""),
      notes: String(row.notes ?? ""),
    }))
    .filter((row) => row.round_id)
}

export function beatmapIdsForRound(
  workspace: Record<string, unknown> | undefined,
  id: string,
): string[] {
  if (!id) return []
  const settings = asRecord(workspace?.settings) ?? {}
  const map = asRecord(settings.roundBeatmaps) ?? {}
  const ids = map[id] ?? map[Number(id)]
  return Array.isArray(ids) ? ids.map(roundId).filter(Boolean) : []
}

/** Lightweight beatmap rows from workspace round details (for scores grid stubs). */
export function roundBeatmapSummaries(
  workspace: Record<string, unknown> | undefined,
  round_id: string,
): Array<{
  id: string
  title: string
  artist: string
  difficulty: string
  slot: string
  cover: string
  setId: string
  osuId: string
  songUrl: string
  bpm: string
  /** Seconds. */
  length: number | null
  mods: unknown
  rankingMetric: string
}> {
  const known = asRecord(workspace?.round_maps) ?? {}
  return beatmapIdsForRound(workspace, round_id).map((id) => {
    const details = beatmapDetails(workspace, round_id, id)
    const prep = asRecord(details.prep) ?? {}
    const map = asRecord(known[id]) ?? {}
    const metadata = asRecord(details.metadata) ?? {}
    const slot = String(details.slot ?? prep.slot ?? "")
    const played = playedBeatmapStats(
      { bpm: metadata.bpm ?? map.bpm, duration: metadata.duration ?? map.duration },
      slot,
      details.mods,
    )
    return {
      id,
      title: String(details.title ?? prep.title ?? id),
      artist: String(details.artist ?? prep.artist ?? ""),
      difficulty: String(details.difficulty ?? prep.difficulty ?? ""),
      slot,
      cover: String(details.cover ?? prep.cover ?? map.cover ?? ""),
      setId: String(details.beatmapSetId ?? map.beatmapSetId ?? ""),
      // Independent sheets have no mappool: their maps are known by the osu! id itself.
      osuId: String(map.osu_beatmap_id ?? (workspace?.edition_id == null ? id : "")),
      songUrl: String(metadata.songUrl ?? map.songUrl ?? ""),
      bpm: String(played.bpm ?? ""),
      length: played.duration || null,
      mods: details.mods,
      rankingMetric: String(details.rankingMetric ?? prep.rankingMetric ?? ""),
    }
  })
}

/** A map saved in an independent sheet, as the beatmap form reads one of a mappool. */
function formBeatmap(workspace: Record<string, unknown> | undefined, round_id: string, id: string) {
  const details = beatmapDetails(workspace, round_id, id)
  return {
    id,
    osuBeatmapId: id,
    slot: details.slot,
    title: details.title,
    artist: details.artist,
    difficulty: details.difficulty,
    mapper: details.mapper,
    mods: details.mods,
    metadata: {
      ...asRecord(details.metadata),
      beatmapSetId: details.beatmapSetId,
      coverUrl: details.cover,
      rankingMetric: details.rankingMetric,
      enableFreeMod: details.enableFreeMod,
    },
  }
}

function beatmapDetails(
  workspace: Record<string, unknown> | undefined,
  round_id: string,
  beatmap_id: string,
) {
  const settings = asRecord(workspace?.settings) ?? {}
  const byRound = asRecord(settings.roundBeatmapDetails) ?? {}
  const byBeatmap = asRecord(byRound[round_id] ?? byRound[Number(round_id)]) ?? {}
  return asRecord(byBeatmap[beatmap_id] ?? byBeatmap[Number(beatmap_id)]) ?? {}
}

function readMappoolBeatmaps(pool: Record<string, unknown>) {
  const rows = asRecordArray(pool.beatmaps)
  const maps = rows.map((row) => {
    const meta = asRecord(row.metadata) ?? {}
    return {
      id: roundId(row.id ?? row.beatmap_id ?? row.osuBeatmapId),
      slot: String(row.slot ?? ""),
      title: String(row.title ?? ""),
      artist: String(row.artist ?? ""),
      difficulty: String(row.difficulty ?? row.version ?? ""),
      cover: String(row.coverUrl ?? row.cover_url ?? meta.coverUrl ?? meta.cover_url ?? ""),
      rankingMetric: String(meta.rankingMetric ?? meta.ranking_metric ?? ""),
      enableFreeMod: Boolean(meta.enableFreeMod ?? meta.enable_free_mod),
    }
  })
  return sortBySlot(maps, (map) => map.slot)
}

function readMetric(value: unknown): WinCondition {
  const raw = String(value ?? "").toLowerCase()
  if (raw === "score" || raw === "score_v2" || raw === "accuracy" || raw === "combo") return raw
  return "score_v2"
}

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
      <div className="sheets-workspace-rounds__strip">
        {rounds.length ? (
          <Tabs
            className="sheets-workspace-rounds__tabs"
            value={currentRound?.round_id ?? null}
            onValueChange={(value) => setActiveRound(String(value ?? ""))}
          >
            <TabsList aria-label={t("dashboard:sheets.roundsTitle")}>
              {rounds.map((round) => (
                <TabsTrigger key={round.round_id} value={round.round_id}>
                  {round.name || `${t("dashboard:sheets.roundColumn")} ${round.round_id}`}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : (
          <Text muted>{t("dashboard:sheets.noRounds")}</Text>
        )}
        {canManage ? (
          <div className="sheets-workspace-rounds__actions">
            <Button size="sm" variant="outline" onClick={() => openRoundForm("create")}>
              <IconPlus className="icon icon--sm" />
              {t("dashboard:sheets.roundCreate")}
            </Button>
            {currentRound ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <IconButton variant="ghost" aria-label={t("dashboard:sheets.roundActions")} />
                  }
                >
                  <IconDots className="icon icon--sm" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => openRoundForm("edit")}>
                    <IconPencil />
                    {t("dashboard:sheets.roundEdit")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openAddMaps}>
                    <IconPlus />
                    {t("dashboard:sheets.roundAddMaps")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={openManageMaps}>
                    <IconSettings />
                    {t("dashboard:sheets.mapSettings")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleteRoundOpen(true)}>
                    <IconTrash />
                    {t("dashboard:sheets.roundDelete")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}
      </div>
      {currentRound?.notes ? <Text muted>{currentRound.notes}</Text> : null}
      {currentRound && currentBeatmaps.length === 0 ? (
        <EmptyState title={t("dashboard:sheets.roundNoMaps")}>
          {canManage ? (
            <Button onClick={openAddMaps}>{t("dashboard:sheets.roundAddMaps")}</Button>
          ) : null}
        </EmptyState>
      ) : null}

      <Dialog open={roundForm !== null} onOpenChange={(open) => !open && setRoundForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t(roundForm === "edit" ? "dashboard:sheets.roundEdit" : "dashboard:sheets.roundCreate")}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            {editionId && roundForm !== "edit" ? (
              <FormField
                label={t("dashboard:sheets.roundColumn")}
                description={t("dashboard:sheets.roundEditionHint")}
              >
                <EntitySelect
                  options={editionOptions}
                  value={newRoundId || null}
                  onValueChange={(value) => setNewRoundId(value ?? "")}
                  placeholder={t("dashboard:common.select")}
                />
              </FormField>
            ) : null}
            <FormField
              label={t("dashboard:sheets.roundName")}
              description={editionId ? t("dashboard:sheets.roundNameHint") : undefined}
            >
              <Input
                value={newRoundName}
                maxLength={96}
                onChange={(event) => setNewRoundName(event.target.value)}
              />
            </FormField>
            <FormField
              label={t("dashboard:sheets.notes")}
              description={t("dashboard:sheets.roundNotesHint")}
            >
              <Textarea
                value={newRoundNotes}
                maxLength={4000}
                rows={3}
                onChange={(event) => setNewRoundNotes(event.target.value)}
              />
            </FormField>
            <Toolbar>
              <Button onClick={() => saveRound()} disabled={!canSaveRound}>
                {t("dashboard:common.save")}
              </Button>
              <Button variant="outline" onClick={() => setRoundForm(null)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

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
      <Dialog open={addMapsOpen && Boolean(editionId)} onOpenChange={setAddMapsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.roundAddMaps")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:sheets.roundSelectMappool")}
              description={t("dashboard:sheets.roundMappoolHint")}
            >
              <EntitySelect
                options={mappoolOptions}
                value={selectedMappool || null}
                onValueChange={(value) => {
                  setSelectedMappool(value ?? "")
                  setSelectedBeatmaps([])
                }}
                placeholder={t("dashboard:sheets.roundSelectMappool")}
              />
            </FormField>
            {availableBeatmaps.length === 0 ? (
              <Text muted>{t("dashboard:sheets.roundNoMaps")}</Text>
            ) : (
              <>
                <label className="sheets-workspace-rounds__pick-all">
                  <Checkbox
                    checked={allSelected}
                    disabled={!addableIds.length}
                    onCheckedChange={() => setSelectedBeatmaps(allSelected ? [] : addableIds)}
                  />
                  {t("dashboard:sheets.selectAllMaps")}
                  <Text muted>
                    {selectedBeatmaps.length}/{addableIds.length}
                  </Text>
                </label>
                <div className="sheets-workspace-rounds__map-list">
                  {availableBeatmaps.map((map) => {
                    const added = currentBeatmaps.includes(map.id)
                    const checked = selectedBeatmaps.includes(map.id)
                    return (
                      <label
                        key={map.id}
                        className="sheets-workspace-rounds__map"
                        data-added={added || undefined}
                        style={
                          map.cover
                            ? ({
                                ["--sheets-beatmap-cover" as string]: coverUrlValue(map.cover),
                              } as CSSProperties)
                            : undefined
                        }
                      >
                        <Checkbox
                          checked={added || checked}
                          disabled={added || !map.id}
                          onCheckedChange={() =>
                            setSelectedBeatmaps((rows) =>
                              checked ? rows.filter((id) => id !== map.id) : [...rows, map.id],
                            )
                          }
                        />
                        <SlotChip slot={map.slot} colors={slotColors} />
                        <span className="sheets-workspace-rounds__settings-main">
                          <span className="sheets-workspace-rounds__settings-title">
                            {map.title || map.id}
                          </span>
                          <span className="sheets-workspace-rounds__settings-meta">
                            {[map.difficulty && `[${map.difficulty}]`, map.artist]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        {added ? (
                          <Badge variant="outline">{t("dashboard:sheets.mapAlreadyAdded")}</Badge>
                        ) : null}
                      </label>
                    )
                  })}
                </div>
              </>
            )}
            <Toolbar>
              <Button disabled={!selectedBeatmaps.length} onClick={() => void addBeatmaps()}>
                {t("dashboard:sheets.roundAddSelected")}
              </Button>
              <Button variant="outline" onClick={() => setAddMapsOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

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

      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent className="sheets-workspace-rounds__manage-dialog" style={{ maxWidth: "48rem" }}>
          <DialogHeader>
            <DialogTitle>{t("dashboard:sheets.mapSettings")}</DialogTitle>
          </DialogHeader>
          <div className="sheets-workspace-rounds__map-settings">
            <SlotFilter
              className="sheets-workspace-rounds__mod-rail"
              groups={modGroups}
              value={modTab}
              colors={slotColors}
              onChange={setModTab}
            />
            <div>
              {filteredDrafts.length === 0 ? (
                <EmptyState title={t("dashboard:sheets.roundNoMaps")} />
              ) : (
                <div className="sheets-workspace-rounds__settings-list">
                  {filteredDrafts.map((draft) => (
                    <div key={draft.id} className="sheets-workspace-rounds__settings-row">
                      <SlotChip slot={draft.slot} colors={slotColors} />
                      <div className="sheets-workspace-rounds__settings-main">
                        <span className="sheets-workspace-rounds__settings-title">
                          {draft.title || draft.id}
                          {draft.difficulty ? ` [${draft.difficulty}]` : ""}
                        </span>
                        <span className="sheets-workspace-rounds__settings-meta">
                          {[draft.artist, draft.id].filter(Boolean).join(" · ")}
                        </span>
                        <Input
                          value={draft.notes}
                          placeholder={t("dashboard:sheets.notes")}
                          onChange={(e) =>
                            setMapDrafts((rows) =>
                              rows.map((row) =>
                                row.id === draft.id ? { ...row, notes: e.target.value } : row,
                              ),
                            )
                          }
                        />
                      </div>
                      <EntitySelect
                        value={draft.rankingMetric}
                        options={winOptions}
                        onValueChange={(value) =>
                          setMapDrafts((rows) =>
                            rows.map((row) =>
                              row.id === draft.id
                                ? { ...row, rankingMetric: readMetric(value) }
                                : row,
                            ),
                          )
                        }
                      />
                      <label className="field" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                        <Switch
                          checked={draft.enableFreeMod}
                          onCheckedChange={(checked) =>
                            setMapDrafts((rows) =>
                              rows.map((row) =>
                                row.id === draft.id
                                  ? { ...row, enableFreeMod: Boolean(checked) }
                                  : row,
                              ),
                            )
                          }
                          aria-label="FM"
                        />
                        <Badge variant="outline">FM</Badge>
                      </label>
                      <Toolbar>
                        {editionId ? null : (
                          <IconButton
                            variant="outline"
                            aria-label={t("dashboard:mappools.editBeatmap")}
                            title={t("dashboard:mappools.editBeatmap")}
                            onClick={() => openEditMap(draft.id)}
                          >
                            <IconPencil className="icon icon--sm" />
                          </IconButton>
                        )}
                        <IconButton
                          variant="destructive"
                          aria-label={t("dashboard:sheets.roundDeleteMap")}
                          title={t("dashboard:sheets.roundDeleteMap")}
                          onClick={() => setDeleteBeatmapId(draft.id)}
                        >
                          <IconTrash className="icon icon--sm" />
                        </IconButton>
                      </Toolbar>
                    </div>
                  ))}
                </div>
              )}
              <div className="sheets-workspace-rounds__settings-footer">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openAddMaps}
                >
                  <IconPlus className="icon icon--sm" />
                  {t("dashboard:sheets.roundAddMaps")}
                </Button>
                <Toolbar>
                  <Button variant="outline" onClick={() => setManageOpen(false)}>
                    {t("dashboard:common.cancel")}
                  </Button>
                  <Button loading={savingMaps} onClick={() => void saveMapSettings()}>
                    {t("dashboard:common.save")}
                  </Button>
                </Toolbar>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Stack>
  )
}
