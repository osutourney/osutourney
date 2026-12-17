"use client"

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  HexColorField,
  Input,
  Stack,
  Toolbar,
} from "@osutourney/ui"
import {
  capacityFromEnabledCodes,
  DEFAULT_ENABLED_ROUND_CODES,
  DIVISION_ROUND_CODE_OPTIONS,
  normalizeEnabledRoundCodes,
  type RoundCode,
} from "@osutourney/contracts"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useNotify } from "@/components/notify/toast"
import { roundCodeLabel } from "@/features/competition/round-options"
import { createEditionDivision, patchEditionDivision } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { SettingsGrid } from "@/features/settings/settings-card"
import { asRecord } from "@/lib/format-record"
import "./division-form-dialog.css"

type Row = Record<string, unknown>
type FormState = {
  name: string
  color: string
  bracketType: "single" | "double"
  enabledCodes: RoundCode[]
  /** Teams that enter groups; only used when the Groups stage is enabled. */
  groupTeams: string
}

const EMPTY_FORM: FormState = {
  name: "",
  color: "#5b8def",
  bracketType: "single",
  enabledCodes: [...DEFAULT_ENABLED_ROUND_CODES],
  groupTeams: "",
}

function formFromRow(row: Row): FormState {
  const settings = asRecord(row.settings) ?? {}
  const stored = normalizeEnabledRoundCodes(settings.enabledRoundCodes)
  return {
    name: String(row.name ?? ""),
    color: typeof row.color === "string" && row.color ? row.color : "#5b8def",
    bracketType: settings.bracketType === "double" ? "double" : "single",
    enabledCodes: stored.length > 0 ? stored : [...DEFAULT_ENABLED_ROUND_CODES],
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
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editionId: string
  /** Row being edited; `null` creates a new division. */
  division: Row | null
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)

  useEffect(() => {
    if (open) setForm(division ? formFromRow(division) : EMPTY_FORM)
  }, [open, division])

  const save = useMutation({
    mutationFn: () => {
      const enabledCodes = form.enabledCodes.length > 0 ? form.enabledCodes : [...DEFAULT_ENABLED_ROUND_CODES]
      const capacity = capacityFromEnabledCodes(enabledCodes)
      const groupTeams = Math.floor(Number(form.groupTeams))
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        color: form.color.trim() || null,
        capacity,
        settings: {
          enabledRoundCodes: enabledCodes,
          bracketType: form.bracketType,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {division ? t("dashboard:tournament.editDivision") : t("dashboard:tournament.createDivision")}
          </DialogTitle>
        </DialogHeader>
        <Stack spacing="tight">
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
          {form.enabledCodes.includes("groups") ? (
            <FormField
              label={t("dashboard:divisions.groupTeams")}
              description={t("dashboard:divisions.groupTeamsHint")}
            >
              <Input
                type="number"
                min={1}
                value={form.groupTeams}
                onChange={(event) => setForm((current) => ({ ...current, groupTeams: event.target.value }))}
              />
            </FormField>
          ) : null}
          <Toolbar>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("dashboard:common.cancel")}
            </Button>
            <Button disabled={!form.name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
              {division ? t("dashboard:common.save") : t("dashboard:common.create")}
            </Button>
          </Toolbar>
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
