"use client"

import {
  buildFormatPreset,
  FORMAT_PRESET_IDS,
  FORMAT_PRESET_SIZES,
  formatInputFromPreset,
  type FormatPresetId,
} from '@osutourney/rules/format-presets';
import { OptionCards, PropGrid, Segmented, Text } from "@osutourney/ui"
import { IconAdjustments, IconLayoutGrid, IconStairs, IconSwords, IconTournament, IconUsersPlus } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { FormatPreview } from "@/components/format-preview"
import { useNotify } from "@/components/notify/toast"
import { patchEdition } from "@/lib/dashboard-api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { applyFormatPreset } from "./apply-format-preset"
import { readFormatPreset } from "./setup-readiness"
import { StepForm, type FormStepProps } from "./wizard-config-steps"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

type Row = Record<string, unknown>

const ICONS = {
  knockout: <IconSwords size={24} />,
  traditional: <IconTournament size={24} />,
  groups: <IconLayoutGrid size={24} />,
  suiji: <IconStairs size={24} />,
  draft: <IconUsersPlus size={24} />,
  custom: <IconAdjustments size={24} />,
} satisfies Record<FormatPresetId, unknown>

/** Presets with something that staff still have to check or run by hand. */
const MANUAL_NOTES: ReadonlySet<FormatPresetId> = new Set(["suiji", "draft"])

/** Step 1: pick the kind of tournament. It fills rounds, rules and team size; all stays editable. */
export function FormatPresetStep({
  edition,
  editionId,
  divisions,
  onSaved,
  onStateChange,
}: FormStepProps & {
  edition: Row
  editionId: string
  divisions: readonly Row[]
}) {
  const { t } = useSiteI18n()
  const notify = useNotify()
  const qc = useQueryClient()
  const stored = readFormatPreset(edition)
  // An edition set up before presets keeps what it has unless staff pick one.
  const [id, setId] = useState<FormatPresetId>(stored?.id ?? (divisions.length > 0 ? "custom" : "traditional"))
  const [teams, setTeams] = useState<number | null>(stored?.teams ?? null)

  const preset = useMemo(() => (id === "custom" ? null : buildFormatPreset(id, teams ?? undefined)), [id, teams])
  const input = useMemo(() => (preset ? formatInputFromPreset(preset) : null), [preset])
  const unchanged = stored?.id === id && (preset == null || stored.teams === preset.teams)

  const save = useMutation({
    mutationFn: async () => {
      if (!preset) {
        const { structure } = readStoredEditionSettings(edition.settings)
        await patchEdition(editionId, {
          settings: patchedEditionSettings(edition.settings, { structure: { ...structure, formatPreset: { id } } }),
        })
        return { kept: 0 }
      }
      return applyFormatPreset({ editionId, edition, divisions, preset })
    },
    onSuccess: async ({ kept }) => {
      // The next step saves the whole settings: it must start from the ones just written.
      await qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      if (kept > 0) notify.info(t("dashboard:formatPreset.keptRounds", { count: kept }))
      else notify.success(t("dashboard:formatPreset.saved"))
      onSaved()
    },
    onError: (error) => notify.error(error),
    // A failure halfway leaves part of the format saved: show what there is.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["dash-edition", editionId] })
      void qc.invalidateQueries({ queryKey: ["division-assignment"] })
      void qc.invalidateQueries({ queryKey: ["rounds", editionId] })
      void qc.invalidateQueries({ queryKey: ["brackets"] })
    },
  })

  return (
    <StepForm
      saving={save.isPending}
      canSubmit
      // Coming back to this step must not undo what staff changed after picking the format.
      onSubmit={() => (unchanged ? onSaved() : save.mutate())}
      onStateChange={onStateChange}
    >
      <OptionCards
        aria-label={t("dashboard:formatPreset.title")}
        value={id}
        onValueChange={(next) => {
          setId(next)
          setTeams(stored?.id === next ? stored.teams : null)
        }}
        options={FORMAT_PRESET_IDS.map((value) => ({
          value,
          title: t(`dashboard:formatPreset.options.${value}`),
          description: t(`dashboard:formatPreset.help.${value}`),
          icon: ICONS[value],
        }))}
      />
      {preset && input && id !== "custom" ? (
        <>
          <PropGrid columns={2}>
            <FormField label={t("dashboard:formatPreset.teams")} description={t("dashboard:formatPreset.teamsHint")}>
              <Segmented
                aria-label={t("dashboard:formatPreset.teams")}
                value={String(preset.teams)}
                onValueChange={(next) => setTeams(Number(next))}
                options={[...FORMAT_PRESET_SIZES[id]]
                  .sort((a, b) => a - b)
                  .map((size) => ({ value: String(size), label: String(size) }))}
              />
            </FormField>
          </PropGrid>
          <Text muted>
            {t("dashboard:formatPreset.fills", {
              size: preset.edition.teamSize,
              roster: preset.edition.teamRoster,
              bestOf: preset.rules.bestOf,
              bans: preset.rules.bansPerTeam,
              protects: preset.rules.protectsPerTeam,
            })}
          </Text>
          <FormatPreview input={input} />
          {MANUAL_NOTES.has(id) ? <Text muted>{t(`dashboard:formatPreset.manual.${id}`)}</Text> : null}
          {!unchanged && divisions.length > 0 ? (
            <Text className="setup-wizard__notice">
              {t(divisions.length > 1 ? "dashboard:formatPreset.severalDivisions" : "dashboard:formatPreset.replaces")}
            </Text>
          ) : null}
        </>
      ) : null}
    </StepForm>
  )
}
