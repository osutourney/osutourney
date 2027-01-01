"use client"

import { Button, Checkbox, Dialog, DialogContent, DialogHeader, DialogTitle, HexColorField, Input, PropSwitch, Stack, Toolbar, NumberStepper } from "@osutourney/ui"
import { groupStageConfigSchema } from '@osutourney/contracts/group-stage';
import { groupStageTotals, readGroupStageConfig, type GroupStageConfig } from '@osutourney/rules/group-stage';
import { type GroupBypassLike } from '@osutourney/rules/qualifier-advancement';
import {
  capacityFromEnabledCodes,
  DEFAULT_ENABLED_ROUND_CODES,
  DIVISION_ROUND_CODE_OPTIONS,
  normalizeEnabledRoundCodes,
  type RoundCode,
} from '@osutourney/rules/round-templates';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { FormatPreview } from "@/components/format-preview"
import { DEFAULT_GROUP_STAGE, GroupStageFields } from "@/features/settings/group-stage-fields"
import { useNotify } from "@/components/notify/toast"
import { roundCodeLabel } from "@/features/competition/round-options"
import { getEdition } from "@/lib/dashboard-api"
import { createEditionDivision, patchEditionDivision } from "@/lib/divisions-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SettingsGrid } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import "./division-form-dialog.css"
import { readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

type Row = Record<string, unknown>
type FormState = {
  name: string
  color: string
  bracketType: "single" | "double"
  grandFinalReset: boolean
  enabledCodes: RoundCode[]
  /** The app draws the groups and seeds the bracket; off for groups staff run by hand. */
  groupsAuto: boolean
  groupStage: GroupStageConfig
  /** Teams that enter groups when staff run them by hand. */
  groupTeams: string
}

const EMPTY_FORM: FormState = {
  name: "",
  color: "#5b8def",
  bracketType: "single",
  grandFinalReset: false,
  enabledCodes: [...DEFAULT_ENABLED_ROUND_CODES],
  groupsAuto: true,
  groupStage: DEFAULT_GROUP_STAGE,
  groupTeams: "",
}

function formFromRow(row: Row): FormState {
  const settings = asRecord(row.settings) ?? {}
  const stored = normalizeEnabledRoundCodes(settings.enabledRoundCodes)
  const groupStage = readGroupStageConfig(settings)
  return {
    name: String(row.name ?? ""),
    color: typeof row.color === "string" && row.color ? row.color : "#5b8def",
    bracketType: settings.bracketType === "double" ? "double" : "single",
    grandFinalReset: settings.grandFinalReset === true,
    enabledCodes: stored.length > 0 ? stored : [...DEFAULT_ENABLED_ROUND_CODES],
    // A division that already had groups by hand keeps them until staff turn this on.
    groupsAuto: groupStage != null || !stored.includes("groups"),
    groupStage: groupStage ?? DEFAULT_GROUP_STAGE,
    groupTeams: typeof settings.groupTeams === "number" ? String(settings.groupTeams) : "",
  }
}

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64) || "division"
  )
}

function toggleCode(codes: RoundCode[], code: RoundCode, enabled: boolean): RoundCode[] {
  if (enabled) return normalizeEnabledRoundCodes([...codes, code])
  return codes.filter((entry) => entry !== code)
}

/**
 * Create or edit a division. Creating one also creates its rounds on the server
 * from the enabled codes selected here.
 */
export function DivisionFormDialog({
  open,
  onOpenChange,
  editionId,
  division,
  single,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  /** Row being edited; `null` creates a new division. */
  division: Row | null
  /** The only division of the edition: only its format is edited. */
  single?: boolean
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)

  useEffect(() => {
    if (open) setForm(division ? formFromRow(division) : EMPTY_FORM)
  }, [open, division])

  const edition = useQuery({
    queryKey: ["dash-edition", editionId],
    queryFn: () => getEdition(editionId),
    enabled: open,
  })
  const hasGroups = form.enabledCodes.includes("groups")
  const preview = useMemo(() => {
    const structure = readStoredEditionSettings(edition.data?.settings).structure
    return {
      enabledCodes: form.enabledCodes.length > 0 ? form.enabledCodes : DEFAULT_ENABLED_ROUND_CODES,
      bracketType: form.bracketType,
      grandFinalReset: form.grandFinalReset,
      groupStage: form.groupsAuto ? form.groupStage : null,
      groupTeams: Math.floor(Number(form.groupTeams)) || null,
      groupBypass: structure?.groupBypass as GroupBypassLike | undefined,
    }
  }, [edition.data, form])
  const groupsInvalid = hasGroups && form.groupsAuto && !groupStageConfigSchema.safeParse(form.groupStage).success

  const save = useMutation({
    mutationFn: () => {
      const enabledCodes = form.enabledCodes.length > 0 ? form.enabledCodes : [...DEFAULT_ENABLED_ROUND_CODES]
      const capacity = capacityFromEnabledCodes(enabledCodes)
      const groupStage = enabledCodes.includes("groups") && form.groupsAuto ? form.groupStage : null
      const groupTeams = groupStage
        ? groupStageTotals(groupStage, form.bracketType === "double").teams
        : Math.floor(Number(form.groupTeams))
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        color: form.color.trim() || null,
        capacity,
        settings: {
          enabledRoundCodes: enabledCodes,
          bracketType: form.bracketType,
          grandFinalReset: form.bracketType === "double" && form.grandFinalReset,
          groupStage,
          groupTeams: enabledCodes.includes("groups") && groupTeams >= 1 ? groupTeams : null,
        },
      }
      if (!division) body.slug = slugify(form.name.trim())
      return division
        ? patchEditionDivision(String(division.id), body)
        : createEditionDivision(editionId, body)
    },
    onSuccess: () => {
      notify.success(division ? t("dashboard:tournament.divisionUpdated") : t("dashboard:tournament.divisionCreated"))
      onOpenChange(false)
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
      void qc.invalidateQueries({ queryKey: ["brackets"] })
    },
    onError: (error) => notify.error(error),
  })

  const dialogTitle = () => {
    if (single) return t("dashboard:divisions.editFormat")
    return division ? t("dashboard:tournament.editDivision") : t("dashboard:tournament.createDivision")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {dialogTitle()}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
          {single ? null : (
            <>
              <FormField label={t("dashboard:divisions.name")}>
                <Input
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder={t("dashboard:tournament.divisionNamePlaceholder")}
                />
              </FormField>
              <FormField label={t("dashboard:tournament.divisionColor")}>
                <HexColorField
                  value={form.color || "#5b8def"}
                  aria-label={t("dashboard:tournament.divisionColor")}
                  onChange={(color) => setForm((current) => ({ ...current, color }))}
                />
              </FormField>
            </>
          )}
          <FormField
            label={t("dashboard:structure.bracketType")}
            optionsHelp={[
              {
                label: t("dashboard:structure.bracketSingle"),
                description: t("dashboard:structure.bracketTypeHelp.single"),
              },
              {
                label: t("dashboard:structure.bracketDouble"),
                description: t("dashboard:structure.bracketTypeHelp.double"),
              },
            ]}
          >
            <EntitySelect
              value={form.bracketType}
              onValueChange={(next) =>
                setForm((current) => ({
                  ...current,
                  bracketType: next === "double" ? "double" : "single",
                }))
              }
              options={[
                { value: "single", label: t("dashboard:structure.bracketSingle") },
                { value: "double", label: t("dashboard:structure.bracketDouble") },
              ]}
            />
          </FormField>
          {form.bracketType === "double" ? (
            <PropSwitch
              label={t("dashboard:structure.grandFinalReset")}
              hint={t("dashboard:structure.grandFinalResetHint")}
              checked={form.grandFinalReset}
              onCheckedChange={(next) => setForm((current) => ({ ...current, grandFinalReset: next }))}
            />
          ) : null}
          <FormField
            label={t("dashboard:divisions.enabledRounds")}
            description={t("dashboard:divisions.enabledRoundsHint")}
          >
            <SettingsGrid columns={2}>
              {DIVISION_ROUND_CODE_OPTIONS.map((code) => {
                const checked = form.enabledCodes.includes(code)
                const id = `division-round-${code}`
                return (
                  <label key={code} htmlFor={id} className="division-form__round-option">
                    <Checkbox
                      id={id}
                      checked={checked}
                      onCheckedChange={(value) =>
                        setForm((current) => ({
                          ...current,
                          enabledCodes: toggleCode(current.enabledCodes, code, value === true),
                        }))
                      }
                    />
                    <span>{roundCodeLabel(code)}</span>
                  </label>
                )
              })}
            </SettingsGrid>
          </FormField>
          {hasGroups ? (
            <PropSwitch
              label={t("dashboard:groups.auto")}
              hint={t("dashboard:groups.autoHint")}
              checked={form.groupsAuto}
              onCheckedChange={(next) => setForm((current) => ({ ...current, groupsAuto: next }))}
            />
          ) : null}
          {hasGroups && form.groupsAuto ? (
            <GroupStageFields
              value={form.groupStage}
              onChange={(groupStage) => setForm((current) => ({ ...current, groupStage }))}
              double={form.bracketType === "double"}
            />
          ) : null}
          {hasGroups && !form.groupsAuto ? (
            <FormField
              label={t("dashboard:divisions.groupTeams")}
              description={t("dashboard:divisions.groupTeamsHint")}
            >
              <NumberStepper
                min={1}
                value={form.groupTeams}
                onChange={(next) => setForm((current) => ({ ...current, groupTeams: next }))}
              />
            </FormField>
          ) : null}
          <FormatPreview input={preview} />
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!form.name.trim() || groupsInvalid} loading={save.isPending} onClick={() => save.mutate()}>
              {division ? t("dashboard:common.save") : t("dashboard:common.create")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
