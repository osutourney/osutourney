"use client"

import { readFmRules, type FmRulesSource } from '@osutourney/contracts/fm-rules-inheritance';
import { type FmRules } from '@osutourney/contracts/mod-score';
import { fmMinModsLabel } from '@osutourney/contracts/referee-rules-facts';
import { Stack, Text } from "@osutourney/ui"
import { EntitySelect } from "@/components/entity-select"
import { FormField } from "@/components/form-field"
import { useSiteI18n } from "@/features/i18n/use-site-i18n"
import {
  emptyFmRulesForm,
  FmRulesFormFields,
  fmRulesFormFromRules,
  fmRulesPayloadFromForm,
  variantsFromAnyOf,
  type FmRulesFormValues,
} from "@/features/fm-rules/fm-rules-form-fields"

import "./fm-rules.css"

/** One level (edition, mappool or beatmap) of the Free Mod rules inheritance. */
export type FmRulesDraft = { mode: "inherit" | "custom"; form: FmRulesFormValues }

/** Draft for a level whose container (settings / rules / metadata) may define `fmRules`. */
export function fmRulesDraftFrom(container: unknown): FmRulesDraft {
  const own = readFmRules(container)
  if (!own) return { mode: "inherit", form: emptyFmRulesForm() }
  return { mode: "custom", form: fmRulesFormFromRules(own) }
}

/** `fmRules: null` means Inherit; otherwise the validated custom rules. */
export function fmRulesFromDraft(
  draft: FmRulesDraft,
): { ok: true; fmRules: FmRules | null } | { ok: false; error: string } {
  if (draft.mode === "inherit") return { ok: true, fmRules: null }
  const result = fmRulesPayloadFromForm(draft.form)
  if (!result.ok) return result
  return { ok: true, fmRules: result.body.fmRules }
}

function summarize(rules: FmRules): string {
  return [
    ...(rules.minMods ? [fmMinModsLabel(rules)] : []),
    ...rules.requiredGroups.map((group) => `${group.count} × ${variantsFromAnyOf(group.anyOf).join(" / ")}`),
  ].join(" · ")
}

export function useFmRulesLabels() {
  const { t } = useSiteI18n()
  return {
    rule: t("dashboard:mappools.fmRule"),
    count: t("dashboard:mappools.fmRuleCount"),
    countHint: t("dashboard:mappools.fmRuleCountHint"),
    perTeam: t("dashboard:mappools.fmRulePerTeam"),
    variants: t("dashboard:mappools.fmRuleVariants"),
    variantsHint: t("dashboard:mappools.fmRuleVariantsHint"),
    variantsPlaceholder: t("dashboard:mappools.fmRuleVariantsPlaceholder"),
    addVariant: t("dashboard:mappools.fmRuleAddVariant"),
    addRule: t("dashboard:mappools.fmRuleAdd"),
    removeRule: t("dashboard:mappools.fmRuleRemove"),
    hint: t("dashboard:mappools.fmRuleHint"),
    minMods: t("dashboard:mappools.fmMinMods"),
    minModsHint: t("dashboard:mappools.fmMinModsHint"),
    weights: t("dashboard:mappools.fmWeights"),
    weightsHint: t("dashboard:mappools.fmWeightsHint"),
  }
}

/**
 * Inherit / Customize editor for Free Mod rules. Shows what the level would
 * inherit (and from where) while in Inherit mode.
 */
export function FmRulesInheritEditor({
  draft,
  onChange,
  inherited,
  hideModeSelect = false,
}: {
  draft: FmRulesDraft
  onChange: (next: FmRulesDraft) => void
  /** Effective rules coming from the level above, if any. */
  inherited?: { rules: FmRules | undefined; source: FmRulesSource }
  /** The caller already toggles Inherit / Customize (edition Rules tab switch). */
  hideModeSelect?: boolean
}) {
  const { t } = useSiteI18n()
  const labels = useFmRulesLabels()

  return (
    <Stack spacing="loose">
      {hideModeSelect ? null : (
      <FormField
        label={t("dashboard:mappools.fmMode")}
        description={t("dashboard:mappools.fmModeHint")}
        optionsHelp={[
          {
            label: t("dashboard:mappools.fmInherit"),
            description: t("dashboard:mappools.fmModeHelp.inherit"),
          },
          {
            label: t("dashboard:mappools.fmCustomize"),
            description: t("dashboard:mappools.fmModeHelp.custom"),
          },
        ]}
      >
        <EntitySelect
          value={draft.mode}
          onValueChange={(next) => onChange({ ...draft, mode: next === "custom" ? "custom" : "inherit" })}
          options={[
            { value: "inherit", label: t("dashboard:mappools.fmInherit") },
            { value: "custom", label: t("dashboard:mappools.fmCustomize") },
          ]}
        />
      </FormField>
      )}

      {draft.mode === "inherit" ? (
        <Text muted>
          {inherited?.rules
            ? t("dashboard:mappools.fmInheritedFrom", {
                source: t(`dashboard:mappools.fmSource.${inherited.source}`),
                rules: summarize(inherited.rules),
              })
            : t("dashboard:mappools.fmNoInherited")}
        </Text>
      ) : (
        <FmRulesFormFields
          form={draft.form}
          onChange={(form) => onChange({ ...draft, form })}
          labels={labels}
        />
      )}
    </Stack>
  )
}
