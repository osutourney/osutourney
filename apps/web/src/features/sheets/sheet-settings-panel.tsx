"use client"

import {
  Button,
  HexColorField,
  Input,
  Panel,
  Stack,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { EntitySelect } from "@/components/entity-select"
import { EntityThumb } from "@/components/entity-thumb"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { getEdition } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  clearWorkspaceIcon,
  patchWorkspace,
  updateWorkspaceIcon,
  uploadWorkspaceIcon,
} from "@/features/sheets/api"
import {
  metaDraftFromRecord,
  SheetMetaEditor,
  mergeMetaForSave,
} from "@/features/sheets/sheet-meta-editor"
import { WorkspaceIconPicker } from "@/features/sheets/workspace-icon-picker"
import { beatmapSlotOptions } from "@/features/mappool/beatmap-form-dialog"
import { ScoreColorStopsEditor } from "@/features/settings/score-color-stops-editor"
import { SlotColorsEditor } from "@/features/settings/slot-colors-editor"
import { readEditionSettings, resolveSlotColors } from "@/features/settings/config"
import { asRecord } from "@/lib/format-record"
import {
  normalizeScoreStops,
  type ScoreColorStopsByMetric,
  type WinCondition,
} from "@/lib/score-visuals"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

const WIN_CONDITION_OPTIONS: Array<{
  value: WinCondition
  label: string
  help: "Score" | "Accuracy" | "Combo" | "ScoreV2"
}> = [
  { value: "score_v2", label: "ScoreV2", help: "ScoreV2" },
  { value: "score", label: "Score", help: "Score" },
  { value: "accuracy", label: "Accuracy", help: "Accuracy" },
  { value: "combo", label: "Combo", help: "Combo" },
]

type Draft = {
  winCondition: WinCondition
  teamSize: string
  teamRoster: string
  defaultSlots: string
  qualifierSlots: string
  accentColor: string
  slotColors: Record<string, string>
  scoreColorStops: ScoreColorStopsByMetric
  workspaceName: string
}

function listToString(value: unknown): string {
  return Array.isArray(value) ? value.map((row) => String(row)).join(", ") : ""
}

function draftFromSheet(
  sheet: Record<string, unknown> | undefined,
  edition: Record<string, unknown> | undefined,
  workspace: Record<string, unknown> | undefined,
): {
  raw: Record<string, unknown>
  meta: Record<string, unknown>
  draft: Draft
} {
  const meta = asRecord(sheet?.meta) ?? asRecord(asRecord(sheet?.content)?.meta) ?? {}
  const metaAppearance = asRecord(meta.appearance) ?? {}
  const editionSettings = readStoredEditionSettings(asRecord(edition?.settings) ?? sheet?.settings)
  const appearance = asRecord(editionSettings.appearance) ?? metaAppearance
  const picked = (...values: unknown[]) => values.find((value) => value != null && value !== "")
  const winCondition = String(
    picked(
      edition?.winCondition,
      edition?.win_condition,
      meta.win_condition,
      editionSettings.win_condition,
      "score_v2",
    ),
  ) as WinCondition
  const teamSize = picked(edition?.teamSize, edition?.team_size, meta.team_size, 1)
  const teamRoster = picked(
    edition?.teamRoster,
    edition?.team_roster,
    meta.team_roster,
    teamSize,
  )
  return {
    raw: meta,
    meta,
    draft: {
      winCondition: ["score", "score_v2", "accuracy", "combo"].includes(winCondition)
        ? winCondition
        : "score_v2",
      teamSize: String(teamSize),
      teamRoster: String(teamRoster),
      defaultSlots: listToString(
        picked(editionSettings.defaultMapSlots, meta.defaultMapSlots),
      ),
      qualifierSlots: listToString(
        picked(editionSettings.qualifierMapSlots, meta.qualifierMapSlots),
      ),
      accentColor:
        typeof appearance.accentColor === "string" ? appearance.accentColor : "#ff66aa",
      slotColors: resolveSlotColors(readEditionSettings(editionSettings)),
      scoreColorStops: normalizeScoreStops(appearance.scoreColorStops),
      workspaceName: String(workspace?.name ?? ""),
    },
  }
}

export function SheetSettingsPanel({
  sheet,
  workspace,
  canManage = false,
  editionId,
  saving,
  editionSaving,
  onSave,
  onSaveEdition,
  onWorkspaceChange,
  members,
}: {
  /** Members panel rendered under General. */
  members?: ReactNode
  sheet: Record<string, unknown> | undefined
  workspace?: Record<string, unknown> | null
  canManage?: boolean
  editionId?: string
  saving?: boolean
  editionSaving?: boolean
  onSave: (value: Record<string, unknown>) => void
  onSaveEdition: (value: Record<string, unknown>) => void
  onWorkspaceChange?: (next: Record<string, unknown>) => void
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [iconOpen, setIconOpen] = useState(false)
  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId!),
    enabled: Boolean(editionId),
  })
  const parsed = useMemo(
    () => draftFromSheet(sheet, edition.data, workspace ?? undefined),
    [edition.data, sheet, workspace],
  )
  const metaDraft = useMemo(() => metaDraftFromRecord(parsed.meta).draft, [parsed.meta])
  const [draft, setDraft] = useState<Draft>(parsed.draft)
  const [meta, setMeta] = useState(metaDraft)

  useEffect(() => {
    setDraft(parsed.draft)
    setMeta(metaDraft)
  }, [metaDraft, parsed.draft])

  const editionSettings = readEditionSettings(edition.data ?? sheet?.settings)
  const slotColors = resolveSlotColors(editionSettings)
  const workspaceId = String(workspace?.id ?? "")
  const workspaceSettings = asRecord(workspace?.settings) ?? {}
  const iconUrl = typeof workspaceSettings.iconUrl === "string" ? workspaceSettings.iconUrl : null

  const iconMutation = useMutation({
    mutationFn: async (input: { kind: "url"; url: string } | { kind: "file"; file: File }) => {
      if (!workspaceId) throw new Error(t("dashboard:sheets.editionMissing"))
      if (input.kind === "file") return (await uploadWorkspaceIcon(workspaceId, input.file)).workspace
      return updateWorkspaceIcon(workspaceId, input.url)
    },
    onSuccess: (next) => {
      onWorkspaceChange?.(next as Record<string, unknown>)
      void qc.invalidateQueries({ queryKey: ["user-workspace"] })
      notify.success(t("dashboard:common.saved"))
      setIconOpen(false)
    },
    onError: (error) => notify.error(error),
  })

  const clearIconMutation = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error(t("dashboard:sheets.editionMissing"))
      return clearWorkspaceIcon(workspaceId)
    },
    onSuccess: (next) => {
      onWorkspaceChange?.(next as Record<string, unknown>)
      void qc.invalidateQueries({ queryKey: ["user-workspace"] })
      notify.success(t("dashboard:common.saved"))
      setIconOpen(false)
    },
    onError: (error) => notify.error(error),
  })

  const workspaceMutation = useMutation({
    mutationFn: (body: { name?: string; slug?: string }) => patchWorkspace(workspaceId, body),
    onSuccess: (next) => {
      onWorkspaceChange?.(next as Record<string, unknown>)
      notify.success(t("dashboard:common.saved"))
    },
    onError: (error) => notify.error(error),
  })

  function save() {
    const teamSize = Math.max(1, Number(draft.teamSize) || 1)
    const teamRoster = Math.max(teamSize, Number(draft.teamRoster) || teamSize)
    onSave(mergeMetaForSave(parsed.raw, meta))
    onSaveEdition({
      winCondition: draft.winCondition,
      teamSize,
      teamRoster,
      settings: {
        ...patchedEditionSettings(edition.data?.settings, {}),
        appearance: {
          ...readStoredEditionSettings(edition.data?.settings).appearance,
          accentColor: draft.accentColor,
          slotColors: draft.slotColors,
          scoreColorStops: draft.scoreColorStops,
        },
        // Slot lists follow slot colors; no separate catalog in settings.
        defaultMapSlots: beatmapSlotOptions(undefined, draft.slotColors).map((option) => option.value),
        qualifierMapSlots: beatmapSlotOptions(undefined, draft.slotColors).map((option) => option.value),
      },
    })
    if (canManage && workspaceId && draft.workspaceName !== String(workspace?.name ?? "")) {
      workspaceMutation.mutate({
        name: draft.workspaceName || undefined,
      })
    }
  }

  const saveBar = (
    <Toolbar>
      <Button disabled={saving || editionSaving} loading={workspaceMutation.isPending} onClick={save}>
        {t("dashboard:common.save")}
      </Button>
    </Toolbar>
  )

  return (
    <Tabs defaultValue="general">
      <TabsList>
        <TabsTrigger value="general">{t("dashboard:sheets.settingsGeneral")}</TabsTrigger>
        <TabsTrigger value="colors">{t("dashboard:sheets.settingsColors")}</TabsTrigger>
      </TabsList>

      <TabsContent value="general">
    <Stack spacing="loose">
      <Panel variant="glass" tight>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.settingsGeneral")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="tight">
            {canManage && workspaceId ? (
              <>
                <Toolbar>
                  <FormField label={t("dashboard:sheets.workspaceName")}>
                    <Input
                      value={draft.workspaceName}
                      disabled={workspaceMutation.isPending}
                      onChange={(event) =>
                        setDraft((d) => ({ ...d, workspaceName: event.target.value }))
                      }
                    />
                  </FormField>
                </Toolbar>
                <Toolbar>
                  <EntityThumb kind="icon" name={draft.workspaceName} src={iconUrl} />
                  <Button
                    size="sm"
                    variant="outline"
                    loading={iconMutation.isPending}
                    onClick={() => setIconOpen(true)}
                  >
                    {t("dashboard:sheets.changeWorkspaceIcon")}
                  </Button>
                </Toolbar>
              </>
            ) : null}
            <FormField
              label={t("dashboard:sheets.settingsWinCondition")}
              description={t("dashboard:edition.winConditionHint")}
              optionsHelp={WIN_CONDITION_OPTIONS.map((option) => ({
                label: option.label,
                description: t(`dashboard:rules.winConditionHelp.${option.help}`),
              }))}
            >
              <EntitySelect
                value={draft.winCondition}
                onValueChange={(next) =>
                  setDraft((d) => ({ ...d, winCondition: (next as WinCondition) ?? "score_v2" }))
                }
                options={WIN_CONDITION_OPTIONS.map(({ value, label }) => ({ value, label }))}
              />
            </FormField>
            <Toolbar>
              <FormField
                label={t("dashboard:sheets.settingsTeamSize")}
                description={t("dashboard:edition.teamSizeHint")}
              >
                <Input
                  type="number"
                  min={1}
                  max={16}
                  value={draft.teamSize}
                  onChange={(event) => setDraft((d) => ({ ...d, teamSize: event.target.value }))}
                />
              </FormField>
              <FormField
                label={t("dashboard:sheets.settingsRosterSize")}
                description={t("dashboard:edition.teamRosterHint")}
              >
                <Input
                  type="number"
                  min={1}
                  max={32}
                  value={draft.teamRoster}
                  onChange={(event) => setDraft((d) => ({ ...d, teamRoster: event.target.value }))}
                />
              </FormField>
            </Toolbar>
            <Text muted>{t("dashboard:sheets.settingsSlotsFromColors")}</Text>
          </Stack>
        </Panel.Body>
      </Panel>

      <Panel variant="glass" tight>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.settingsNotes")}</Text>
        </Panel.Header>
        <Panel.Body>
          <SheetMetaEditor meta={parsed.meta} saving={saving} onSave={(value) => setMeta(metaDraftFromRecord(value).draft)} />
        </Panel.Body>
      </Panel>

      {members ? (
        <Panel variant="glass" tight>
          <Panel.Header>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.tabMembers")}</Text>
          </Panel.Header>
          <Panel.Body>{members}</Panel.Body>
        </Panel>
      ) : null}

      {saveBar}
    </Stack>
      </TabsContent>

      <TabsContent value="colors">
    <Stack spacing="loose">
      <Panel variant="glass" tight>
        <Panel.Header>
          <Text style={{ fontWeight: 600 }}>{t("dashboard:sheets.settingsAppearance")}</Text>
        </Panel.Header>
        <Panel.Body>
          <Stack spacing="tight">
            <FormField
              label={t("dashboard:settings.accentColor")}
              description={t("dashboard:settings.accentColorHint")}
            >
              <HexColorField
                value={draft.accentColor}
                onChange={(accentColor) => setDraft((d) => ({ ...d, accentColor }))}
              />
            </FormField>
            <Text muted>{t("dashboard:settings.slotColors")}</Text>
            <SlotColorsEditor
              value={slotColors}
              onChange={(slotColors) => setDraft((d) => ({ ...d, slotColors }))}
            />
            <ScoreColorStopsEditor
              value={draft.scoreColorStops}
              onChange={(scoreColorStops) => setDraft((d) => ({ ...d, scoreColorStops }))}
            />
          </Stack>
        </Panel.Body>
      </Panel>

      {saveBar}
    </Stack>
      </TabsContent>
      <WorkspaceIconPicker
        open={iconOpen}
        onOpenChange={setIconOpen}
        currentUrl={iconUrl}
        uploading={iconMutation.isPending || clearIconMutation.isPending}
        onSelect={(url) => iconMutation.mutate({ kind: "url", url })}
        onUpload={(file) => iconMutation.mutate({ kind: "file", file })}
        onClear={() => clearIconMutation.mutate()}
      />
    </Tabs>
  )
}
