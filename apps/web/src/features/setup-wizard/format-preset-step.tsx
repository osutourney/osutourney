"use client"

import { rowsOf } from "@/lib/paged-list"
import {
  buildFormatPreset,
  FORMAT_PRESET_IDS,
  FORMAT_PRESET_SIZES,
  formatInputFromPreset,
  type FormatPreset,
  type FormatPresetId,
} from '@osutourney/contracts/format-presets';
import { normalizeEnabledRoundCodes } from '@osutourney/contracts/round-templates';
import { OptionCards, PropGrid, Segmented, Text } from "@osutourney/ui"
import { IconAdjustments, IconLayoutGrid, IconStairs, IconTournament, IconUsersPlus } from "@tabler/icons-react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { FormField } from "@/components/form-field"
import { FormatPreview } from "@/components/format-preview"
import { useNotify } from "@/components/notify/toast"
import { listRounds, patchRound } from "@/features/competition/api"
import { patchEdition } from "@/lib/dashboard-api"
import { createEditionDivision, patchEditionDivision } from "@/features/divisions/api"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import { asRecord } from "@/lib/format-record"
import { toEntityId } from "@/lib/public-id"
import { firstToFromSeries } from "@/lib/rule-extras"
import { readFormatPreset } from "./setup-readiness"
import { DEFAULT_TIMERS, StepForm, type FormStepProps } from "./wizard-config-steps"
import { patchedEditionSettings, readEditionSettings as readStoredEditionSettings } from "@osutourney/contracts/stored-edition-settings"

type Row = Record<string, unknown>

const ICONS = {
  traditional: <IconTournament size={24} />,
  groups: <IconLayoutGrid size={24} />,
  suiji: <IconStairs size={24} />,
  draft: <IconUsersPlus size={24} />,
  custom: <IconAdjustments size={24} />,
} satisfies Record<FormatPresetId, unknown>

/** Presets with something that staff still have to check or run by hand. */
const MANUAL_NOTES: ReadonlySet<FormatPresetId> = new Set(["suiji", "draft"])

/** Edition settings with the rounds, rules and team size of the preset; the rest stays. */
function editionPatch(edition: Row, preset: FormatPreset) {
  const settings = readStoredEditionSettings(edition.settings)
  const structure = settings.structure ?? {}
  const rules = asRecord(settings.match_rules ?? settings.matchRules) ?? {}
  const { bestOf, ...draft } = preset.rules
  // Leaving Suiji takes its tiers away; BWS and tiers set by hand in another format stay.
  const rosterRules = preset.rosterRules
    ?? (readFormatPreset(edition)?.id === "suiji" ? null : settings.rosterRules)
  return {
    ...preset.edition,
    settings: {
      ...patchedEditionSettings(edition.settings, {}),
      structure: {
        ...structure,
        groupBypass: preset.groupBypass,
        formatPreset: { id: preset.id, teams: preset.teams },
      },
      ...(rosterRules !== undefined ? { rosterRules } : {}),
      match_rules: {
        maxAbortsPerMap: 2,
        timeoutsPerTeam: 1,
        optionalTb: true,
        warmups: true,
        lineupMode: "strict",
        ...rules,
        format: "team_match",
        playersPerSide: preset.edition.teamSize,
        draft: {
          ...(asRecord(rules.draft) ?? {}),
          ...draft,
          preset: "classic",
          bestOf,
          firstTo: firstToFromSeries(undefined, bestOf),
        },
        timers: { ...DEFAULT_TIMERS, ...(asRecord(rules.timers) ?? {}) },
      },
    },
  }
}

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
      await patchEdition(editionId, editionPatch(edition, preset))
      // With several divisions each one has its own format: staff edit them one by one.
      if (divisions.length > 1) return { kept: 0 }

      const { capacity, ...settings } = preset.division
      const current = divisions[0]
      const saved = current
        ? await patchEditionDivision(String(current.id), { capacity, settings })
        : await createEditionDivision(editionId, { name: "Main", slug: "main", isDefault: true, capacity, settings })
      const divisionId = String(saved.id ?? current?.id)
      const rounds = rowsOf(await listRounds(toEntityId(editionId)))
        .filter((round) => String(round.division_id) === divisionId)
      const codeOf = (round: Row) => normalizeEnabledRoundCodes([asRecord(round.settings)?.code])[0]
      for (const round of rounds) {
        const code = codeOf(round)
        const bestOf = code && preset.roundBestOf[code]
        const roundSettings = asRecord(round.settings) ?? {}
        const draft = asRecord(roundSettings.draft) ?? {}
        if (!code || (!bestOf && draft.bestOf == null)) continue
        const series = bestOf ?? preset.rules.bestOf
        await patchRound(String(round.id), {
          settings: { ...roundSettings, draft: { ...draft, bestOf: series, firstTo: firstToFromSeries(undefined, series) } },
        })
      }
      // The server keeps rounds that already have a mappool or dates.
      return { kept: rounds.filter((round) => {
        const code = codeOf(round)
        return code != null && !preset.division.enabledRoundCodes.includes(code)
      }).length }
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
